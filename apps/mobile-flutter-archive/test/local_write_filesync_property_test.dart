import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 8.
///
/// **Property 8 : Écriture locale d'abord puis mise en File_Sync.**
/// Pour toute opération métier mutante (création de produit(s) lors du
/// cold-start, vente, client, crédit, remboursement), l'enregistrement est
/// persisté dans le Stockage_Local et réussit sans réseau, et exactement une
/// entrée File_Sync est créée par enregistrement affecté.
///
/// **Validates: Requirements 4.4, 10.1, 13.1, 14.1, 15.3, 17.1**
///
/// Cible sous test : [LocalWrite] (`lib/core/sync/local_write.dart`) — le
/// Gatekeeper offline-first qui combine écriture locale + enfilement
/// `PendingSync` dans une transaction Drift unique. Le Stockage_Local est une
/// base Drift **en mémoire** ([AppDatabase] sur [NativeDatabase.memory]), donc
/// aucune dépendance réseau : le succès de l'écriture matérialise R10.1/R17.1.
///
/// Implémentation PBT : `glados` (≥ 100 itérations via [ExploreConfig]). Les
/// générateurs produisent des jeux de changements variés (entités arbitraires
/// parmi les six types synchronisables) et un nombre arbitraire de ré-écritures
/// du même enregistrement afin d'éprouver l'idempotence (clé de sync = UUID
/// stable de l'enregistrement).
void main() {
  group('Feature: mobile-merchant-suite, Property 8', () {
    Glados2<List<int>, int>(
      // Jeu de changements : chaque élément choisit le type d'entité affectée
      // (indice dans `SyncEntity.values`, borné à [0, 6) = les six entités
      // synchronisables). Chaque élément = un enregistrement logique distinct.
      any.list(any.intInRange(0, SyncEntity.values.length)),
      // Nombre de ré-écritures supplémentaires du MÊME jeu d'enregistrements
      // (0 à 3) avant synchronisation. Sert à prouver l'idempotence : ré-écrire
      // un enregistrement ne duplique pas son entrée File_Sync.
      any.intInRange(0, 4),
      ExploreConfig(numRuns: 150),
    ).test(
      'chaque enregistrement est persisté localement (sans réseau) et donne '
      'exactement une entrée File_Sync, clé de sync = UUID stable '
      '(Validates: Requirements 4.4, 10.1, 13.1, 14.1, 15.3, 17.1)',
      (entityChoices, extraRewrites) async {
        // Stockage_Local en mémoire — recréé à chaque itération pour isoler.
        final db = AppDatabase(NativeDatabase.memory());
        try {
          final localWrite = LocalWrite(db);
          // Instant UTC fixe pour des écritures déterministes.
          final now = DateTime.utc(2024, 1, 1, 12);

          // Construit la liste des enregistrements affectés (id UUID stable et
          // unique par enregistrement logique).
          final records = <_Record>[
            for (var i = 0; i < entityChoices.length; i++)
              _Record(
                entity: SyncEntity.values[entityChoices[i]],
                id: 'rec-$i',
              ),
          ];

          // Écriture locale d'abord PUIS mise en File_Sync, répétée
          // (1 + extraRewrites) fois pour le même jeu d'enregistrements.
          final totalWrites = 1 + extraRewrites;
          for (var w = 0; w < totalWrites; w++) {
            for (final r in records) {
              await localWrite.commitOne(
                write: () => _insertLocalRow(db, r.entity, r.id, now),
                entity: r.entity,
                id: r.id,
                data: <String, dynamic>{'id': r.id, 'write': w},
              );
            }
          }

          // (1) Écriture locale d'abord : chaque enregistrement existe bien
          //     dans sa table locale (réussite sans réseau — R10.1, R17.1).
          for (final r in records) {
            expect(
              await _localRowExists(db, r.entity, r.id),
              isTrue,
              reason: 'enregistrement ${r.entity}/${r.id} non persisté localement',
            );
          }

          // (2) Exactement une entrée File_Sync par enregistrement affecté.
          final pending = await db.select(db.pendingSync).get();
          final pendingKeys =
              pending.map((p) => '${p.entity}/${p.recordId}').toList();
          final expectedKeys = <String>{
            for (final r in records)
              '${syncEntityWire(r.entity)}/${r.id}',
          };

          // Aucune duplication : autant d'entrées que d'enregistrements
          // distincts, malgré les ré-écritures (idempotence).
          expect(pendingKeys, hasLength(expectedKeys.length));
          expect(pendingKeys.toSet(), expectedKeys);

          // (3) Stabilité de la clé : la clé de sync est l'UUID stable de
          //     l'enregistrement et l'entité « wire » correspond.
          for (final r in records) {
            final matches = pending.where(
              (p) =>
                  p.recordId == r.id &&
                  p.entity == syncEntityWire(r.entity),
            );
            expect(
              matches,
              hasLength(1),
              reason: 'clé de sync instable/dupliquée pour ${r.entity}/${r.id}',
            );
          }
        } finally {
          await db.close();
        }
      },
    );
  });
}

/// Enregistrement logique affecté par une écriture (entité + UUID stable).
class _Record {
  const _Record({required this.entity, required this.id});

  final SyncEntity entity;
  final String id;
}

/// Persiste une ligne réelle dans la table du Stockage_Local correspondant à
/// [entity]. Utilise `insertOnConflictUpdate` pour que les ré-écritures du même
/// `id` (idempotence) ne lèvent pas de conflit de clé primaire.
Future<void> _insertLocalRow(
  AppDatabase db,
  SyncEntity entity,
  String id,
  DateTime now,
) async {
  switch (entity) {
    case SyncEntity.product:
      await db.into(db.products).insertOnConflictUpdate(
            ProductsCompanion.insert(
              id: id,
              sku: 'sku-$id',
              name: 'name-$id',
              sellingPriceMinor: 100,
              updatedAt: now,
            ),
          );
    case SyncEntity.customer:
      await db.into(db.customers).insertOnConflictUpdate(
            CustomersCompanion.insert(
              id: id,
              name: 'name-$id',
              updatedAt: now,
            ),
          );
    case SyncEntity.sale:
      await db.into(db.sales).insertOnConflictUpdate(
            SalesCompanion.insert(
              id: id,
              currency: 'CDF',
              subtotalMinor: 100,
              discountMinor: 0,
              totalMinor: 100,
              createdAt: now,
            ),
          );
    case SyncEntity.stockMovement:
      await db.into(db.stockMovements).insertOnConflictUpdate(
            StockMovementsCompanion.insert(
              id: id,
              productId: 'product-$id',
              type: 'OUT',
              quantity: 1,
              createdAt: now,
            ),
          );
    case SyncEntity.credit:
      await db.into(db.credits).insertOnConflictUpdate(
            CreditsCompanion.insert(
              id: id,
              customerId: 'customer-$id',
              storeId: 'store-$id',
              principalMinor: 100,
              currency: 'CDF',
              createdAt: now,
              updatedAt: now,
            ),
          );
    case SyncEntity.creditPayment:
      await db.into(db.creditPayments).insertOnConflictUpdate(
            CreditPaymentsCompanion.insert(
              id: id,
              creditId: 'credit-$id',
              amountMinor: 10,
              createdAt: now,
            ),
          );
    case SyncEntity.commerceProfile:
      await db.into(db.commerceProfile).insertOnConflictUpdate(
            CommerceProfileCompanion.insert(
              id: id,
              businessType: 'retail',
              employeeCountBand: '1-5',
              updatedAt: now,
            ),
          );
    case SyncEntity.expense:
      await db.into(db.expenses).insertOnConflictUpdate(
            ExpensesCompanion.insert(
              id: id,
              tenantId: 'tenant-$id',
              storeId: 'store-$id',
              amountMinor: 100,
              currency: 'CDF',
              category: 'divers',
              createdAt: now,
            ),
          );
  }
}

/// Vérifie qu'une ligne d'identifiant [id] existe dans la table du
/// Stockage_Local correspondant à [entity].
Future<bool> _localRowExists(
  AppDatabase db,
  SyncEntity entity,
  String id,
) async {
  switch (entity) {
    case SyncEntity.product:
      final rows = await (db.select(db.products)
            ..where((t) => t.id.equals(id)))
          .get();
      return rows.isNotEmpty;
    case SyncEntity.customer:
      final rows = await (db.select(db.customers)
            ..where((t) => t.id.equals(id)))
          .get();
      return rows.isNotEmpty;
    case SyncEntity.sale:
      final rows =
          await (db.select(db.sales)..where((t) => t.id.equals(id))).get();
      return rows.isNotEmpty;
    case SyncEntity.stockMovement:
      final rows = await (db.select(db.stockMovements)
            ..where((t) => t.id.equals(id)))
          .get();
      return rows.isNotEmpty;
    case SyncEntity.credit:
      final rows =
          await (db.select(db.credits)..where((t) => t.id.equals(id))).get();
      return rows.isNotEmpty;
    case SyncEntity.creditPayment:
      final rows = await (db.select(db.creditPayments)
            ..where((t) => t.id.equals(id)))
          .get();
      return rows.isNotEmpty;
    case SyncEntity.commerceProfile:
      final rows = await (db.select(db.commerceProfile)
            ..where((t) => t.id.equals(id)))
          .get();
      return rows.isNotEmpty;
    case SyncEntity.expense:
      final rows =
          await (db.select(db.expenses)..where((t) => t.id.equals(id))).get();
      return rows.isNotEmpty;
  }
}
