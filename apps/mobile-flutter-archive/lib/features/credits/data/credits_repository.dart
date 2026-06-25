import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
// Les tables Drift `Credits` / `CreditPayments` génèrent des classes-lignes
// `Credit` / `CreditPayment` qui entreraient en collision avec les entités
// domain du même nom. On masque les noms générés : le repository ne manipule en
// sortie que les entités domain `Credit` / `CreditPayment` (les lignes Drift
// étant inférées dans les `.map(...)`), et en entrée que les companions
// (`CreditsCompanion`, `CreditPaymentsCompanion`) + les accesseurs de table.
import '../../../core/db/app_database.dart' hide Credit, CreditPayment;
// Réimport préfixé pour référencer la classe-ligne Drift `Credit` (masquée
// ci-dessus) dans la reconstruction d'entité, sans collision avec l'entité
// domain `Credit`.
import '../../../core/db/app_database.dart' as db_rows show Credit;
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/entities/credit.dart';
import '../../../domain/entities/credit_payment.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../domain/credit_math.dart';

/// CreditsRepository — couche `data` offline-first des Crédits clients.
///
/// ## Offline-first (pilier non négociable)
/// Toute opération mutante (création de Credit, enregistrement de Remboursement)
/// est persistée **d'abord** dans le Stockage_Local puis mise en File_Sync via
/// le [LocalWrite] (Gatekeeper). Aucune écriture ne dépend du réseau, aucun
/// écran « connexion requise » ni chargement bloquant (R14.1, R14.4, R15.3).
/// Les lectures ([list]/[detail]) interrogent **exclusivement** le Stockage_Local
/// (source de vérité primaire, R17.1) ; le solde restant est recalculé à la
/// volée via [CreditMath] (R15.4). La synchronisation Backend (push/pull) est
/// assurée de façon transparente par le `SyncClient` à partir des entrées
/// `PendingSync` enfilées ici — chaque entité `credit` / `credit_payment`
/// correspond côté Backend aux endpoints `POST /credits`,
/// `POST /credits/:id/payments`, `GET /credits` et `GET /credits/:id`.
///
/// ## Isolation multi-tenant / multi-boutique
/// Les Credits sont rattachés à la Boutique_Active ([activeStoreId]) et au
/// Tenant authentifié ([tenantId]) à la création (R14.2, R14.5). Les lectures
/// sont filtrées par `storeId == activeStoreId` : aucun Credit d'une autre
/// Boutique ou d'un autre Tenant n'est jamais retourné (R15.1, isolation
/// transversale).
///
/// ## Métier critique
/// La validation des montants et le calcul du solde sont délégués à [CreditMath]
/// (couche domain pure, miroir Backend) : montant de prêt strictement positif
/// (R14.3), remboursement ≤ solde restant (R15.5), solde cohérent (R15.4).
class CreditsRepository {
  CreditsRepository(
    this._db,
    this._localWrite, {
    required this.activeStoreId,
    required this.tenantId,
  });

  final AppDatabase _db;
  final LocalWrite _localWrite;

  /// Identifiant de la Boutique_Active à laquelle rattacher les Credits créés et
  /// sur laquelle filtrer les lectures (R14.5, isolation).
  final String activeStoreId;

  /// Identifiant du Tenant authentifié, joint au payload de synchronisation pour
  /// l'attribution explicite (R14.2, R14.5).
  final String tenantId;

  /// Portée d'isolation partagée (Tenant + Boutique_Active), source unique du
  /// filtre d'isolation appliqué aux lectures et aux gardes d'attribution
  /// (R14.2, R14.5, R15.1, défense en profondeur OWASP A01).
  TenantScope get _scope =>
      TenantScope(tenantId: tenantId, storeId: activeStoreId);

  /// Crée un Credit (prêt) pour [customerId] d'un montant [principalMinor]
  /// (R14.1).
  ///
  /// Offline-first : écriture locale puis mise en File_Sync (entité `credit`,
  /// poussée via `POST /credits`), sans dépendance réseau. Le Credit est attribué
  /// à la Boutique_Active et au Tenant (R14.2, R14.5).
  ///
  /// Lève [CreditMathException] (message français) si [principalMinor] n'est pas
  /// strictement positif (R14.3), ou si aucune Boutique_Active / Client n'est
  /// disponible — l'état reste alors inchangé et aucune entrée File_Sync n'est
  /// créée.
  Future<Credit> create({
    required String customerId,
    required int principalMinor,
    required Currency currency,
  }) async {
    // Validation métier AVANT toute écriture : un échec laisse l'état inchangé.
    CreditMath.validatePrincipal(principalMinor); // R14.3
    _requireCustomer(customerId);
    final storeId = _requireActiveStore();

    final id = _localWrite.newId();
    final now = DateTime.now().toUtc();
    final credit = Credit(
      id: id,
      customerId: customerId,
      storeId: storeId,
      principalMinor: principalMinor,
      currency: currency,
      createdAt: now,
      updatedAt: now,
    );

    await _localWrite.commitOne(
      write: () => _db.into(_db.credits).insert(
            CreditsCompanion.insert(
              id: id,
              customerId: customerId,
              storeId: storeId,
              principalMinor: principalMinor,
              currency: currencyCode(currency),
              createdAt: now,
              updatedAt: now,
            ),
          ),
      entity: SyncEntity.credit,
      id: id,
      updatedAt: now,
      data: {
        'id': id,
        'customerId': customerId,
        'storeId': storeId,
        'tenantId': tenantId,
        'principalMinor': principalMinor,
        'currency': currencyCode(currency),
        'createdAt': now.toIso8601String(),
        'updatedAt': now.toIso8601String(),
      },
    );

    return credit;
  }

  /// Liste les Credits de la Boutique_Active avec leur solde restant (R15.1).
  ///
  /// Lecture locale uniquement (offline-first) ; chaque Credit est retourné avec
  /// l'historique de ses Remboursements, ce qui permet de calculer le solde via
  /// [CreditMath.balanceOf] (R15.4). Tri par date de création décroissante.
  Future<List<Credit>> list() async {
    final scope = _scope;
    if (!scope.hasActiveStore) return const <Credit>[];

    final creditRows = await (_db.select(_db.credits)
          ..where((t) => t.storeId.equals(scope.storeId))
          ..orderBy([
            (t) => OrderingTerm(
                  expression: t.createdAt,
                  mode: OrderingMode.desc,
                ),
          ]))
        .get();
    if (creditRows.isEmpty) return const <Credit>[];

    final paymentsByCredit = await _paymentsByCredit(
      creditRows.map((r) => r.id).toList(growable: false),
    );

    final credits = creditRows.map(
      (row) => _creditFromRow(
        row,
        paymentsByCredit[row.id] ?? const <CreditPayment>[],
      ),
    );

    // Défense en profondeur via le [TenantScope] partagé : la requête SQL filtre
    // déjà par Boutique_Active, ce filtre en mémoire écarte une seconde fois tout
    // Credit d'une autre Boutique (OWASP A01).
    return scope.retainByStore(credits, (c) => c.storeId);
  }

  /// Détail d'un Credit avec l'historique de ses Remboursements (R15.2).
  ///
  /// Lecture locale uniquement (offline-first). Retourne `null` si le Credit
  /// n'existe pas dans le Stockage_Local OU n'appartient pas à la Boutique_Active
  /// (garde-fou d'isolation). Le solde restant se calcule via
  /// [CreditMath.balanceOf].
  Future<Credit?> detail(String creditId) async {
    final scope = _scope;
    if (!scope.hasActiveStore) return null;

    final row = await (_db.select(_db.credits)
          ..where(
            (t) => t.id.equals(creditId) & t.storeId.equals(scope.storeId),
          ))
        .getSingleOrNull();
    if (row == null) return null;
    // Défense en profondeur : n'expose le Credit que s'il appartient bien à la
    // Boutique_Active (le filtre SQL le garantit déjà — OWASP A01).
    if (!scope.admitsStore(row.storeId)) return null;

    final paymentsByCredit = await _paymentsByCredit([creditId]);
    return _creditFromRow(
      row,
      paymentsByCredit[creditId] ?? const <CreditPayment>[],
    );
  }

  /// Enregistre un Remboursement de [amountMinor] sur le Credit [creditId]
  /// (R15.3) et retourne le Credit à jour (avec son nouveau solde recalculé,
  /// R15.4).
  ///
  /// Offline-first : écriture locale puis mise en File_Sync (entité
  /// `credit_payment`, poussée via `POST /credits/:id/payments`), sans dépendance
  /// réseau. La date `updatedAt` du Credit est rafraîchie dans la même
  /// transaction.
  ///
  /// Lève [CreditMathException] (message français) si le Credit est introuvable,
  /// si [amountMinor] n'est pas strictement positif, ou s'il dépasse le solde
  /// restant (R15.5) — l'état reste alors inchangé et aucune entrée File_Sync
  /// n'est créée.
  Future<Credit> addPayment({
    required String creditId,
    required int amountMinor,
  }) async {
    final credit = await detail(creditId);
    if (credit == null) {
      throw const CreditMathException('Crédit introuvable.');
    }

    // Validation métier AVANT toute écriture (R15.5) : un échec n'altère ni le
    // solde ni la File_Sync.
    final paidMinor =
        CreditMath.totalPaidMinor(credit.payments, currency: credit.currency);
    final remaining = CreditMath.remainingBalanceMinor(
      principalMinor: credit.principalMinor,
      paidMinor: paidMinor,
    );
    CreditMath.validateRepayment(
      remainingMinor: remaining,
      amountMinor: amountMinor,
    );

    final id = _localWrite.newId();
    final now = DateTime.now().toUtc();

    await _localWrite.commitOne(
      write: () async {
        await _db.into(_db.creditPayments).insert(
              CreditPaymentsCompanion.insert(
                id: id,
                creditId: creditId,
                amountMinor: amountMinor,
                createdAt: now,
              ),
            );
        // Rafraîchit l'horodatage du Credit parent (cohérence de sync).
        await (_db.update(_db.credits)
              ..where((t) => t.id.equals(creditId)))
            .write(CreditsCompanion(updatedAt: Value(now)));
      },
      entity: SyncEntity.creditPayment,
      id: id,
      updatedAt: now,
      data: {
        'id': id,
        'creditId': creditId,
        'storeId': credit.storeId,
        'tenantId': tenantId,
        'amountMinor': amountMinor,
        'currency': currencyCode(credit.currency),
        'createdAt': now.toIso8601String(),
      },
    );

    // Relit l'état à jour (solde recalculé via CreditMath côté appelant, R15.4).
    final updated = await detail(creditId);
    return updated ?? credit;
  }

  /// Charge les Remboursements des Credits [creditIds] groupés par `creditId`,
  /// triés par date croissante (ordre chronologique de l'historique, R15.2).
  Future<Map<String, List<CreditPayment>>> _paymentsByCredit(
    List<String> creditIds,
  ) async {
    if (creditIds.isEmpty) return const <String, List<CreditPayment>>{};

    final currencyByCredit = await _currencyByCredit(creditIds);

    final rows = await (_db.select(_db.creditPayments)
          ..where((t) => t.creditId.isIn(creditIds))
          ..orderBy([(t) => OrderingTerm(expression: t.createdAt)]))
        .get();

    final grouped = <String, List<CreditPayment>>{};
    for (final row in rows) {
      // La devise du Remboursement est celle de son Credit parent (la table
      // CreditPayments ne porte pas de colonne devise — cohérence monétaire
      // garantie par CreditMath).
      final currency = currencyByCredit[row.creditId] ?? Currency.usd;
      grouped.putIfAbsent(row.creditId, () => <CreditPayment>[]).add(
            CreditPayment(
              id: row.id,
              creditId: row.creditId,
              amountMinor: row.amountMinor,
              currency: currency,
              createdAt: row.createdAt,
            ),
          );
    }
    return grouped;
  }

  /// Devise de chaque Credit, indexée par `id` (pour reconstruire les
  /// Remboursements dans la bonne devise).
  Future<Map<String, Currency>> _currencyByCredit(
    List<String> creditIds,
  ) async {
    final rows = await (_db.select(_db.credits)
          ..where((t) => t.id.isIn(creditIds)))
        .get();
    return {
      for (final row in rows) row.id: currencyFromCode(row.currency),
    };
  }

  /// Reconstruit l'entité domain immuable [Credit] depuis une ligne Drift et ses
  /// Remboursements.
  Credit _creditFromRow(db_rows.Credit row, List<CreditPayment> payments) {
    return Credit(
      id: row.id,
      customerId: row.customerId,
      storeId: row.storeId,
      principalMinor: row.principalMinor,
      currency: currencyFromCode(row.currency),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      payments: payments,
    );
  }

  void _requireCustomer(String customerId) {
    if (customerId.trim().isEmpty) {
      throw const CreditMathException(
        'Sélectionnez un client avant de créer un crédit.',
      );
    }
  }

  String _requireActiveStore() {
    if (!_scope.hasActiveStore) {
      throw const CreditMathException(
        'Aucune boutique active sélectionnée.',
      );
    }
    return _scope.storeId;
  }
}

/// Provider du [CreditsRepository], recréé lorsque la Boutique_Active ou le
/// Tenant change (isolation). Le [LocalWrite] est construit à partir de la base
/// locale partagée (`appDatabaseProvider`).
final creditsRepositoryProvider = Provider<CreditsRepository>((ref) {
  final db = ref.watch(appDatabaseProvider);
  return CreditsRepository(
    db,
    LocalWrite(db),
    activeStoreId: ref.watch(activeStoreIdProvider),
    tenantId: ref.watch(currentTenantIdProvider),
  );
});
