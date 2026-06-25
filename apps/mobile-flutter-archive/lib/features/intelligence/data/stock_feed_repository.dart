import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/db/app_database.dart' hide StockMovement;
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/entities/stock_movement.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../domain/brouillon_alimentation.dart';
import '../domain/extracted_item.dart';

/// Échec de validation d'un [BrouillonAlimentation] : au moins un
/// [ExtractedItem] n'a pas de coût unitaire `unitCostMinor` valide (R11.4), ou
/// le brouillon est vide. Aucune écriture locale ni mise en File_Sync n'a lieu
/// lorsqu'elle est levée : l'état du Stockage_Local reste strictement inchangé.
class StockFeedValidationException implements Exception {
  StockFeedValidationException(this.message, {this.blockingItems = const []});

  /// Message d'erreur en français destiné à l'écran de révision (tâche 9.2).
  final String message;

  /// Articles bloquant la validation (coût unitaire manquant ou invalide).
  final List<ExtractedItem> blockingItems;

  @override
  String toString() => 'StockFeedValidationException: $message';
}

/// Mouvement_Stock_IN créé localement à la validation d'un
/// [BrouillonAlimentation].
///
/// Value object de restitution (lecture seule) : l'identifiant stable réutilisé
/// comme clé de File_Sync, le produit alimenté, la quantité entrée (> 0) et le
/// coût d'achat unitaire en [Money] (entier d'unités mineures + devise, R11.6,
/// R18.3).
class StockFeedMovement {
  const StockFeedMovement({
    required this.id,
    required this.productId,
    required this.quantity,
    required this.unitCost,
  });

  final String id;
  final String productId;
  final int quantity;
  final Money unitCost;

  /// Représentation domain immuable réutilisée du cœur métier (`type = IN`).
  StockMovement toStockMovement(DateTime createdAt) => StockMovement(
        id: id,
        productId: productId,
        type: StockMovementType.inbound,
        quantity: quantity,
        createdAt: createdAt,
      );
}

/// Résultat immuable de la validation d'un [BrouillonAlimentation] en
/// Mouvement_Stock_IN.
class StockFeedCommitResult {
  const StockFeedCommitResult({
    required this.storeId,
    required this.movements,
    required this.updatedQuantities,
  });

  /// Boutique_Active alimentée.
  final String storeId;

  /// Mouvements `IN` créés, un par [ExtractedItem] du brouillon (même ordre).
  final List<StockFeedMovement> movements;

  /// Quantités en stock APRÈS alimentation (par `productId`), dérivées de la
  /// somme des mouvements locaux. Permet de vérifier l'augmentation exacte.
  final Map<String, int> updatedQuantities;
}

/// StockFeedRepository — couche `data` **local-first** de l'alimentation du
/// stock par OCR (R7.1, R11.5).
///
/// ## Rôle
/// À la validation d'un [BrouillonAlimentation] révisé, crée pour **chaque**
/// [ExtractedItem] un `Mouvement_Stock_IN` dans le Stockage_Local pour la
/// Boutique_Active (`storeId` du brouillon) et l'ajoute à la File_Sync. Miroir
/// entrée (`type = IN`) du décrément `OUT` de la Caisse : on réutilise la même
/// table [StockMovements] (source de vérité du stock local), le value object
/// [StockMovement] (`type = IN`) et le Gatekeeper d'écriture [LocalWrite].
///
/// ## Offline-first (pilier non négociable)
/// La validation écrit **d'abord** dans le Stockage_Local puis enfile la
/// File_Sync, dans une transaction Drift unique ([LocalWrite.commit]). Aucune
/// dépendance réseau : la validation réussit hors ligne, sans écran « connexion
/// requise » (R7.1). Le stock local étant la somme des mouvements
/// (`IN` ajoute, `OUT` retranche), l'insertion d'un mouvement `IN` de quantité
/// `q` **augmente immédiatement** la quantité du produit de exactement `q`.
///
/// ## Validation `Money` (R11.4, R11.6, R14.6, R18.3)
/// La validation n'aboutit **que si** chaque [ExtractedItem] porte un coût
/// unitaire `unitCostMinor` valide ([BrouillonAlimentation.isReadyForValidation]) :
/// un coût manquant bloque la validation ([StockFeedValidationException]) sans
/// rien écrire. `unitCostMinor` est toujours un [Money] (entier d'unités
/// mineures associé à une devise), jamais négatif ni flottant : la couche
/// domaine ([ExtractedItem] / `OcrDraftMapper`) garantit cet invariant en amont.
///
/// ## Métier critique
/// Aucune logique financière n'est déléguée à l'IA. La quantité d'un mouvement
/// `IN` est strictement positive (invariant [StockMovement]) ; un article de
/// quantité nulle ou négative bloque la validation.
class StockFeedRepository {
  StockFeedRepository(this._db, this._localWrite);

  final AppDatabase _db;
  final LocalWrite _localWrite;

  /// Valide [draft] et crée un `Mouvement_Stock_IN` par [ExtractedItem] dans le
  /// Stockage_Local pour la Boutique_Active, puis enfile chaque mouvement en
  /// File_Sync (local-first, atomique).
  ///
  /// [tenantId] attribue les mouvements au Tenant authentifié pour le payload de
  /// synchronisation (isolation multi-tenant). Le `storeId` est celui du
  /// brouillon (Boutique_Active de destination).
  ///
  /// Lève [StockFeedValidationException] si le brouillon est vide, si un article
  /// n'a pas de coût unitaire valide (R11.4), ou si une quantité n'est pas
  /// strictement positive — dans tous ces cas, **aucune** écriture locale ni
  /// entrée File_Sync n'est produite (l'état reste inchangé). Lève
  /// [ArgumentError] si [tenantId] ou le `storeId` du brouillon est vide.
  Future<StockFeedCommitResult> validateAndCommit(
    BrouillonAlimentation draft, {
    required String tenantId,
  }) async {
    if (tenantId.trim().isEmpty) {
      throw ArgumentError.value(
        tenantId,
        'tenantId',
        'Un Tenant authentifié est requis pour alimenter le stock',
      );
    }
    final storeId = draft.storeId.trim();
    if (storeId.isEmpty) {
      throw ArgumentError.value(
        draft.storeId,
        'storeId',
        'Une Boutique_Active est requise pour alimenter le stock',
      );
    }

    // Garde de validation (R11.4) : le coût unitaire de CHAQUE article doit être
    // renseigné, sinon la validation est bloquée sans aucune écriture.
    if (draft.items.isEmpty) {
      throw StockFeedValidationException(
        'Aucun article à valider : ajoutez au moins un article au brouillon.',
      );
    }
    final missingCost = draft.itemsMissingCost;
    if (missingCost.isNotEmpty) {
      throw StockFeedValidationException(
        "Coût d'achat manquant pour ${missingCost.length} article(s) : "
        'saisissez un coût unitaire avant de valider.',
        blockingItems: missingCost,
      );
    }
    final invalidQuantity = draft.items
        .where((item) => item.quantity <= 0)
        .toList(growable: false);
    if (invalidQuantity.isNotEmpty) {
      throw StockFeedValidationException(
        'Quantité invalide pour ${invalidQuantity.length} article(s) : '
        "la quantité d'entrée doit être strictement positive.",
        blockingItems: invalidQuantity,
      );
    }

    final now = DateTime.now().toUtc();

    // Quantités courantes AVANT alimentation (somme des mouvements locaux),
    // pour restituer l'augmentation exacte produit par les mouvements IN.
    final productIds = draft.items
        .map((item) => item.matchedProductId ?? item.label)
        .toList(growable: false);
    final updated = await _currentQuantities(productIds);

    // Construit un Mouvement_Stock_IN par article (clé stable = id du brouillon
    // + index, idempotence côté File_Sync).
    final movements = <StockFeedMovement>[];
    for (var i = 0; i < draft.items.length; i++) {
      final item = draft.items[i];
      // unitCost est garanti non nul par la garde de validation ci-dessus.
      final unitCost = item.unitCost!;
      final productId = item.matchedProductId ?? item.label;
      movements.add(
        StockFeedMovement(
          id: _movementId(draft.id, i),
          productId: productId,
          quantity: item.quantity,
          unitCost: unitCost,
        ),
      );
      updated[productId] = (updated[productId] ?? 0) + item.quantity;
    }

    // Écriture locale atomique + mise en File_Sync (1 entrée par mouvement IN).
    await _localWrite.commit(
      write: () async {
        for (final movement in movements) {
          await _db.into(_db.stockMovements).insert(
                StockMovementsCompanion.insert(
                  id: movement.id,
                  productId: movement.productId,
                  type: 'IN',
                  quantity: movement.quantity,
                  unitCostMinor: Value(movement.unitCost.amountMinor),
                  reason: Value('stock-feed:${draft.source.name}'),
                  createdAt: now,
                ),
              );
        }
      },
      changes: [
        for (final movement in movements)
          SyncChange(
            entity: SyncEntity.stockMovement,
            id: movement.id,
            updatedAt: now,
            data: <String, dynamic>{
              'id': movement.id,
              'tenantId': tenantId,
              'storeId': storeId,
              'productId': movement.productId,
              'type': 'IN',
              'quantity': movement.quantity,
              'unitCostMinor': movement.unitCost.amountMinor,
              'currency': currencyCode(movement.unitCost.currency),
              'createdAt': now.toIso8601String(),
            },
          ),
      ],
    );

    return StockFeedCommitResult(
      storeId: storeId,
      movements: movements,
      updatedQuantities: updated,
    );
  }

  /// Identifiant stable d'un Mouvement_Stock_IN dérivé du brouillon et de
  /// l'index de l'article ; sert aussi de clé de File_Sync (idempotence).
  String _movementId(String draftId, int index) {
    final base = draftId.trim();
    final prefix = base.isEmpty ? _localWrite.newId() : base;
    return 'mv-in-$prefix-$index';
  }

  /// Quantités en stock courantes (par `productId`), dérivées de la somme des
  /// StockMovements locaux : `IN`/`ADJUSTMENT` ajoutent, `OUT` retranche.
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
}

/// Provider du [StockFeedRepository], adossé au Stockage_Local Drift et au
/// helper offline-first [LocalWrite] partagé.
final stockFeedRepositoryProvider = Provider<StockFeedRepository>((ref) {
  final db = ref.watch(appDatabaseProvider);
  return StockFeedRepository(db, LocalWrite(db));
});

/// Identifiants d'attribution (Boutique_Active + Tenant) à passer à
/// [StockFeedRepository.validateAndCommit] depuis l'écran de révision OCR.
final stockFeedAttributionProvider =
    Provider<({String tenantId, String storeId})>(
  (ref) => (
    tenantId: ref.watch(currentTenantIdProvider),
    storeId: ref.watch(activeStoreIdProvider),
  ),
);
