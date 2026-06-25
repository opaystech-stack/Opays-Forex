import 'package:drift/native.dart' show NativeDatabase;
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';
// On masque les classes-lignes Drift homonymes des entités domain : ce test ne
// manipule en entrée que les companions (`*Companion`) + accesseurs de tables,
// et en sortie que les entités domain renvoyées par les repositories.
import 'package:opaysbiz/core/db/app_database.dart'
    hide Credit, CreditPayment, Customer, Store;
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/admin/stores/data/store_local_source.dart';
import 'package:opaysbiz/features/credits/data/credits_repository.dart';
import 'package:opaysbiz/features/customers/data/customers_repository.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';

/// Test d'intégration « large » d'isolation cross-tenant (R18.2, OWASP A01 —
/// Broken Access Control).
///
/// Objectif : ensemencer des données pour DEUX Tenants (chacun avec sa
/// Boutique — Stores, Customers, Credits, Sales), s'authentifier comme Tenant A,
/// puis vérifier qu'AUCUN repository (boutiques, clients, crédits, ventes) ne
/// retourne jamais une donnée du Tenant B. Toute tentative d'accès cross-tenant
/// échoue (résultat vide / refusé) — c'est le comportement attendu.
///
/// Le test réutilise l'unique [TenantScope] consolidé (tâche 17.6) et les
/// repositories réels, sur une base Drift **en mémoire** (offline-first, aucune
/// dépendance réseau).
///
/// **Validates: Requirements 18.2**
void main() {
  // Tenant A (authentifié) et sa Boutique.
  const tenantA = 'tenant-a';
  const storeA = 'store-a';
  // Tenant B (étranger) et sa Boutique — ne doit JAMAIS fuiter vers A.
  const tenantB = 'tenant-b';
  const storeB = 'store-b';

  late AppDatabase db;

  // Identifiants des enregistrements du Tenant B, capturés à l'ensemencement
  // pour tenter (et échouer à) y accéder depuis le contexte du Tenant A.
  late String customerBId;
  late String creditBId;
  late String saleBId;

  Future<void> seedStore(String id, String tenantId) {
    return db.into(db.stores).insert(
          StoresCompanion.insert(
            id: id,
            name: 'Boutique $id',
            tenantId: tenantId,
            updatedAt: DateTime.utc(2024),
          ),
        );
  }

  Future<String> seedCustomer(String storeId, String name) async {
    final repo = CustomersRepository(db, LocalWrite(db));
    final c = await repo.create(name: name, storeId: storeId);
    return c.id;
  }

  Future<String> seedCredit({
    required String tenantId,
    required String storeId,
    required String customerId,
    required int principalMinor,
  }) async {
    final repo = CreditsRepository(
      db,
      LocalWrite(db),
      activeStoreId: storeId,
      tenantId: tenantId,
    );
    final credit = await repo.create(
      customerId: customerId,
      principalMinor: principalMinor,
      currency: Currency.usd,
    );
    return credit.id;
  }

  Future<String> seedSale({
    required String tenantId,
    required String storeId,
    required String productId,
  }) async {
    final repo = SalesRepository(db, LocalWrite(db));
    final draft = SaleDraft(
      lines: [
        CartLine(
          productId: productId,
          name: 'Article $productId',
          unitPriceMinor: 2500,
          quantity: 1,
        ),
      ],
      currency: Currency.usd,
      saleType: SaleType.manual,
    );
    final result = await repo.commitConfirmedSale(
      draft,
      tenantId: tenantId,
      storeId: storeId,
    );
    return result.saleId;
  }

  setUp(() async {
    db = AppDatabase(NativeDatabase.memory());

    // --- Données du Tenant A ---
    await seedStore(storeA, tenantA);
    await seedCustomer(storeA, 'Awa (A)');
    final custA = await seedCustomer(storeA, 'Beni (A)');
    await seedCredit(
      tenantId: tenantA,
      storeId: storeA,
      customerId: custA,
      principalMinor: 30000,
    );
    await seedSale(tenantId: tenantA, storeId: storeA, productId: 'p-a');

    // --- Données du Tenant B (étranger, à ne jamais exposer à A) ---
    await seedStore(storeB, tenantB);
    customerBId = await seedCustomer(storeB, 'Zoe (B)');
    creditBId = await seedCredit(
      tenantId: tenantB,
      storeId: storeB,
      customerId: customerBId,
      principalMinor: 99000,
    );
    saleBId = await seedSale(tenantId: tenantB, storeId: storeB, productId: 'p-b');
  });

  tearDown(() async {
    await db.close();
  });

  group('Isolation cross-tenant : authentifie comme Tenant A (R18.2)', () {
    // Portée du Tenant A authentifié, telle qu'utilisée par tous les repositories.
    final scopeA = TenantScope(tenantId: tenantA, storeId: storeA);

    test('TenantScope refuse explicitement le Tenant B et sa Boutique', () {
      // Défense en profondeur : la portée du Tenant A n'admet jamais le Tenant B
      // ni sa Boutique.
      expect(scopeA.admitsTenant(tenantB), isFalse);
      expect(scopeA.admitsStore(storeB), isFalse);
      // ...mais admet bien ses propres identifiants.
      expect(scopeA.admitsTenant(tenantA), isTrue);
      expect(scopeA.admitsStore(storeA), isTrue);
    });

    test('Repository Boutiques : ne retourne que les Boutiques du Tenant A', () async {
      final source = DriftStoreLocalSource(db);

      final storesA = await source.storesForTenant(tenantA);
      expect(storesA.map((s) => s.id), [storeA]);
      expect(
        storesA.every((s) => s.tenantId == tenantA),
        isTrue,
        reason: 'Aucune Boutique du Tenant B ne doit apparaître',
      );

      // Le contrôleur du Selecteur_Boutiques (couche application) n'expose que
      // les Boutiques du Tenant A et refuse de basculer sur celle du Tenant B.
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: tenantA,
      );
      await controller.load();
      expect(controller.state.stores.map((s) => s.id), [storeA]);
      controller.selectStore(storeB); // tentative cross-tenant → ignorée
      expect(controller.state.activeStoreId, storeA);
    });

    test('Repository Boutiques : aucune Boutique du Tenant B exposée à A', () async {
      final source = DriftStoreLocalSource(db);
      final storesA = await source.storesForTenant(tenantA);
      expect(storesA.any((s) => s.id == storeB), isFalse);
    });

    test('Repository Clients : isole par Tenant + Boutique', () async {
      final repo = CustomersRepository(db, LocalWrite(db));

      // Lecture légitime du Tenant A → uniquement ses Clients.
      final clientsA = await repo.list(storeId: storeA, tenantId: tenantA);
      expect(clientsA, hasLength(2));
      expect(clientsA.every((c) => c.storeId == storeA), isTrue);

      // Tentative cross-tenant : Tenant A lit la Boutique du Tenant B → refusé.
      final crossStore = await repo.list(storeId: storeB, tenantId: tenantA);
      expect(crossStore, isEmpty);

      // Tentative cross-tenant inverse : Tenant B lit la Boutique du Tenant A.
      final crossTenant = await repo.list(storeId: storeA, tenantId: tenantB);
      expect(crossTenant, isEmpty);
    });

    test('Repository Crédits : ne retourne jamais un Credit du Tenant B', () async {
      // Repository scopé sur le Tenant A authentifié + sa Boutique_Active.
      final repoA = CreditsRepository(
        db,
        LocalWrite(db),
        activeStoreId: storeA,
        tenantId: tenantA,
      );

      final creditsA = await repoA.list();
      expect(creditsA, hasLength(1));
      expect(creditsA.every((c) => c.storeId == storeA), isTrue);
      expect(creditsA.any((c) => c.id == creditBId), isFalse);

      // Accès direct au Credit du Tenant B par son id → refusé (null).
      expect(await repoA.detail(creditBId), isNull);
    });

    test('Repository Ventes : la lecture scopée Boutique exclut les ventes du Tenant B',
        () async {
      // La Boutique_Active du Tenant A est résolue par le Selecteur (toujours une
      // Boutique de A). On lit les Ventes par Boutique_Active comme le fait l'app,
      // puis on applique la défense en profondeur du TenantScope partagé.
      final rows = await (db.select(db.sales)
            ..where((t) => t.storeId.equals(scopeA.storeId)))
          .get();
      final isolated = scopeA.retainByStore(rows, (s) => s.storeId);

      expect(isolated, hasLength(1));
      expect(isolated.every((s) => s.storeId == storeA), isTrue);
      expect(isolated.any((s) => s.id == saleBId), isFalse);

      // La vente du Tenant B existe bien en base mais hors de la portée de A.
      final allSales = await db.select(db.sales).get();
      expect(allSales.any((s) => s.id == saleBId), isTrue);
      expect(
        scopeA.retainByStore(allSales, (s) => s.storeId).any((s) => s.id == saleBId),
        isFalse,
        reason: 'La vente du Tenant B ne doit jamais entrer dans la portée de A',
      );
    });

    test('Invariant global : aucune donnee rattachee a une Boutique du Tenant B '
        'admise dans la portee de A', () async {
      // Toutes les Boutiques du Tenant B.
      final storesB = await DriftStoreLocalSource(db).storesForTenant(tenantB);
      expect(storesB, isNotEmpty);
      for (final s in storesB) {
        expect(scopeA.admitsStore(s.id), isFalse);
        expect(scopeA.admitsTenant(s.tenantId), isFalse);
      }
    });
  });
}
