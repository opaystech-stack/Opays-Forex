import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/entities/sale_draft.dart';
import '../../../domain/entities/sale_result.dart';
import '../../../domain/entities/stock_movement.dart';
import '../../../domain/money.dart';
import '../../../domain/sale_calculator.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../domain/stock_service.dart';

/// SalesRepository — couche `data` offline-first de la Caisse (POS).
///
/// ## Pattern Gatekeeper (contrainte d'architecture critique)
/// La saisie vocale (ou IA) ne doit **JAMAIS** écrire directement dans SQLite.
/// Le seul point d'entrée de persistance d'une Vente est
/// [commitConfirmedSale], qui n'accepte qu'un [SaleDraft] **déjà confirmé**
/// (l'entité immuable et non persistée de la tâche 1.2). Le flux imposé est :
///
/// 1. Capture (voix / saisie) → construction d'un [SaleDraft] en mémoire.
/// 2. Étape de confirmation explicite côté UI — le « portail ».
/// 3. À la confirmation **seulement**, l'UI appelle [commitConfirmedSale] qui
///    persiste localement puis enfile la synchronisation.
///
/// Aucune méthode ne persiste à partir d'un texte vocal brut : le brouillon doit
/// d'abord franchir le portail de confirmation côté présentation.
///
/// ## Offline-first (pilier non négociable)
/// La Vente et ses StockMovements sont persistés **d'abord** dans le
/// Stockage_Local (SQLite/Drift) puis mis en File_Sync via [LocalWrite]
/// (Gatekeeper d'écriture, transaction atomique). Aucune dépendance réseau,
/// jamais d'écran « connexion requise » ni de chargement bloquant :
/// - la Vente est enregistrée localement avant toute communication réseau
///   (R10.1) ;
/// - le stock est décrémenté immédiatement par l'écriture d'un StockMovement
///   `OUT` par produit vendu (le stock local étant la somme des mouvements,
///   l'insertion du mouvement EST le décrément immédiat — R10.2) ;
/// - la Vente **et** chaque mouvement sont ajoutés à la File_Sync, y compris
///   lorsque le stock est insuffisant (R10.3).
///
/// ## Métier critique
/// Les totaux sont calculés par [computeSale] (`SaleCalculator`, domain pur,
/// miroir Backend) ; le décrément et la détection de stock insuffisant (non
/// bloquante, R10.5) sont délégués à [StockService]. Aucune logique financière
/// n'est déléguée à l'IA.
///
/// ## Isolation multi-tenant / multi-boutique
/// Chaque Vente est attribuée à la Boutique_Active (`storeId`) et au Tenant
/// authentifié (`tenantId`) fournis par l'appelant (R10.6) ; ces identifiants
/// sont écrits localement et joints au payload de synchronisation.
class SalesRepository {
  SalesRepository(this._db, this._localWrite);

  final AppDatabase _db;
  final LocalWrite _localWrite;

  /// Persiste une Vente **confirmée** localement puis l'enfile pour
  /// synchronisation (Gatekeeper).
  ///
  /// [draft] est un [SaleDraft] ayant déjà franchi le portail de confirmation
  /// (jamais un texte vocal brut). [tenantId] et [storeId] attribuent la Vente
  /// au Tenant authentifié et à la Boutique_Active (R10.6).
  ///
  /// Déroulé (offline-first) :
  /// 1. Calcule les totaux via [computeSale] (miroir Backend).
  /// 2. Calcule le décrément de stock via [StockService] : un StockMovement
  ///    `OUT` par produit vendu, généré même en cas de stock insuffisant
  ///    (R10.2, R10.3, R10.5).
  /// 3. Dans **une seule transaction** ([LocalWrite.commit]) : insère la Vente
  ///    et tous les StockMovements, puis enfile exactement une entrée File_Sync
  ///    par enregistrement affecté (1 vente + N mouvements).
  ///
  /// Retourne le [SaleResult] persisté (identifiant de vente, totaux, mouvements
  /// générés). Lève [ArgumentError] si [tenantId] ou [storeId] est vide — l'état
  /// reste alors inchangé et aucune entrée File_Sync n'est créée.
  Future<SaleResult> commitConfirmedSale(
    SaleDraft draft, {
    required String tenantId,
    required String storeId,
  }) async {
    // Attribution obligatoire AVANT toute écriture (R10.6) : un échec laisse
    // l'état inchangé. La résolution Tenant + Boutique_Active passe par l'unique
    // [TenantScope] partagé (cohérence avec les lectures isolées).
    final scope = TenantScope(tenantId: tenantId, storeId: storeId);
    if (!scope.hasTenant) {
      throw ArgumentError.value(
        tenantId,
        'tenantId',
        'Un Tenant authentifié est requis pour enregistrer une vente',
      );
    }
    if (!scope.hasActiveStore) {
      throw ArgumentError.value(
        storeId,
        'storeId',
        'Une Boutique_Active est requise pour enregistrer une vente',
      );
    }

    final currency = draft.currency;
    final saleId = _localWrite.newId();
    final now = DateTime.now().toUtc();

    // 1. Totaux (domain pur, miroir Backend).
    final computed = computeSale(
      currency: currency,
      lines: draft.lines
          .map(
            (line) => SaleLineInput(
              productId: line.productId,
              quantity: line.quantity,
              unitPriceMinor: line.unitPriceMinor,
            ),
          )
          .toList(growable: false),
      discountMinor: draft.discountMinor,
    );

    // 2. Décrément immédiat du stock (R10.2). Les quantités courantes sont
    // dérivées des StockMovements (source de vérité du stock local) afin de
    // détecter un éventuel stock insuffisant sans jamais bloquer (R10.5).
    final productIds =
        draft.lines.map((l) => l.productId).toList(growable: false);
    final currentQuantities = await _currentQuantities(productIds);
    final decrement = StockService.applyDecrement(
      currentQuantities: currentQuantities,
      lines: draft.lines
          .map(
            (line) => StockDecrementLine(
              productId: line.productId,
              quantity: line.quantity,
            ),
          )
          .toList(growable: false),
      now: now,
      saleId: saleId,
    );
    final movements = decrement.movements;

    // 3. Écriture locale atomique + mise en File_Sync (1 vente + N mouvements).
    // L'enfilement a lieu y compris en cas de stock insuffisant (R10.3).
    await _localWrite.commit(
      write: () async {
        await _db.into(_db.sales).insert(
              SalesCompanion.insert(
                id: saleId,
                customerId: Value(draft.customerId),
                storeId: Value(storeId),
                saleType: Value(_saleTypeWire(draft.saleType)),
                currency: currencyCode(currency),
                subtotalMinor: computed.subtotalMinor,
                discountMinor: computed.discountMinor,
                totalMinor: computed.totalMinor,
                createdAt: now,
              ),
            );
        for (final movement in movements) {
          await _db.into(_db.stockMovements).insert(
                StockMovementsCompanion.insert(
                  id: movement.id,
                  productId: movement.productId,
                  type: _movementTypeWire(movement.type),
                  quantity: movement.quantity,
                  saleId: Value(saleId),
                  createdAt: movement.createdAt,
                ),
              );
        }
      },
      changes: [
        SyncChange(
          entity: SyncEntity.sale,
          id: saleId,
          updatedAt: now,
          data: <String, dynamic>{
            'id': saleId,
            'tenantId': tenantId,
            'storeId': storeId,
            'customerId': draft.customerId,
            'saleType': _saleTypeWire(draft.saleType),
            'currency': currencyCode(currency),
            'subtotalMinor': computed.subtotalMinor,
            'discountMinor': computed.discountMinor,
            'totalMinor': computed.totalMinor,
            'createdAt': now.toIso8601String(),
            'lines': computed.lines
                .map(
                  (l) => <String, dynamic>{
                    'productId': l.productId,
                    'quantity': l.quantity,
                    'unitPriceMinor': l.unitPriceMinor,
                    'lineDiscountMinor': l.lineDiscountMinor,
                  },
                )
                .toList(growable: false),
          },
        ),
        for (final movement in movements)
          SyncChange(
            entity: SyncEntity.stockMovement,
            id: movement.id,
            updatedAt: now,
            data: <String, dynamic>{
              'id': movement.id,
              'tenantId': tenantId,
              'storeId': storeId,
              'saleId': saleId,
              'productId': movement.productId,
              'type': _movementTypeWire(movement.type),
              'quantity': movement.quantity,
              'createdAt': movement.createdAt.toIso8601String(),
            },
          ),
      ],
    );

    return SaleResult(
      saleId: saleId,
      currency: currency,
      subtotalMinor: computed.subtotalMinor,
      discountMinor: computed.discountMinor,
      totalMinor: computed.totalMinor,
      movements: movements,
    );
  }

  /// Pré-évalue les éventuels stocks insuffisants d'un [SaleDraft] **sans rien
  /// persister** (lecture seule), afin que l'étape de confirmation UI puisse
  /// afficher un avertissement non bloquant (R10.5) AVANT que le Commercant ne
  /// confirme. La détection réutilise la logique pure de [StockService] : aucune
  /// décision de blocage n'est prise ici (la Vente reste toujours possible).
  ///
  /// Retourne la liste (éventuellement vide) des [StockShortage] constatés, dans
  /// l'ordre des lignes du brouillon.
  Future<List<StockShortage>> previewShortages(SaleDraft draft) async {
    final productIds =
        draft.lines.map((l) => l.productId).toList(growable: false);
    final current = await _currentQuantities(productIds);
    final shortages = <StockShortage>[];
    for (final line in draft.lines) {
      final available = current[line.productId] ?? 0;
      if (StockService.isInsufficient(available, line.quantity)) {
        shortages.add(
          StockShortage(
            productId: line.productId,
            requested: line.quantity,
            available: available,
          ),
        );
      }
    }
    return shortages;
  }

  /// Quantités en stock courantes (par `productId`), dérivées de la somme des
  /// StockMovements locaux : `IN` ajoute, `OUT` retranche, `ADJUSTMENT` ajoute.
  ///
  /// Sert uniquement à la détection (non bloquante) d'un stock insuffisant : le
  /// stock local n'a pas de colonne dédiée, les mouvements en sont la source de
  /// vérité.
  Future<Map<String, int>> _currentQuantities(List<String> productIds) async {
    if (productIds.isEmpty) return <String, int>{};

    final rows = await (_db.select(_db.stockMovements)
          ..where((t) => t.productId.isIn(productIds)))
        .get();

    final quantities = <String, int>{};
    for (final row in rows) {
      final delta = row.type == 'OUT' ? -row.quantity : row.quantity;
      quantities[row.productId] = (quantities[row.productId] ?? 0) + delta;
    }
    return quantities;
  }

  /// Mappe l'origine d'une vente vers sa représentation persistée / « wire ».
  static String _saleTypeWire(SaleType type) {
    switch (type) {
      case SaleType.voice:
        return 'VOICE';
      case SaleType.manual:
        return 'MANUAL';
    }
  }

  /// Mappe le sens d'un mouvement de stock vers sa représentation persistée /
  /// « wire » (miroir Backend : IN | OUT | ADJUSTMENT).
  static String _movementTypeWire(StockMovementType type) {
    switch (type) {
      case StockMovementType.inbound:
        return 'IN';
      case StockMovementType.outbound:
        return 'OUT';
      case StockMovementType.adjustment:
        return 'ADJUSTMENT';
    }
  }
}

/// Provider du [SalesRepository], adossé au Stockage_Local Drift et au helper
/// offline-first [LocalWrite] partagé.
final salesRepositoryProvider = Provider<SalesRepository>((ref) {
  return SalesRepository(
    ref.watch(appDatabaseProvider),
    LocalWrite(ref.watch(appDatabaseProvider)),
  );
});

/// Identifiants d'attribution (Boutique_Active + Tenant) à passer à
/// [SalesRepository.commitConfirmedSale] depuis l'étape de confirmation UI.
///
/// Exposé séparément pour rappeler que l'attribution (R10.6) est résolue au
/// moment de la confirmation, à partir de la Boutique_Active courante
/// ([activeStoreIdProvider]) et du Tenant authentifié
/// ([currentTenantIdProvider]).
final saleAttributionProvider = Provider<({String tenantId, String storeId})>(
  (ref) => (
    tenantId: ref.watch(currentTenantIdProvider),
    storeId: ref.watch(activeStoreIdProvider),
  ),
);
