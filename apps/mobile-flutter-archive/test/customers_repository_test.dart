import 'package:drift/native.dart' show NativeDatabase;
import 'package:flutter_test/flutter_test.dart';
// La table Drift `Customers` génère une classe-ligne `Customer` qui entrerait en
// collision avec l'entité domain `Customer` ; on masque la classe générée.
import 'package:opaysbiz/core/db/app_database.dart' hide Customer;
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/features/customers/data/customers_repository.dart';

/// Tests unitaires du `CustomersRepository` (R13.1 écriture locale + File_Sync,
/// R13.2 liste depuis le Stockage_Local pour la Boutique_Active, R13.5
/// restriction au Tenant). Utilise une base Drift en mémoire comme
/// Stockage_Local — aucune dépendance réseau (offline-first).
void main() {
  late AppDatabase db;
  late CustomersRepository repo;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = CustomersRepository(db, LocalWrite(db));
  });

  tearDown(() async {
    await db.close();
  });

  // Insère une Boutique rattachée à un Tenant (prérequis d'isolation).
  Future<void> seedStore(String id, String tenantId) async {
    await db.into(db.stores).insert(
          StoresCompanion.insert(
            id: id,
            name: 'Boutique $id',
            tenantId: tenantId,
            updatedAt: DateTime.utc(2024),
          ),
        );
  }

  group('create (R13.1 — écriture locale puis File_Sync)', () {
    test('persiste le Client localement ET enfile une entrée PendingSync', () async {
      await seedStore('s1', 't1');

      final customer = await repo.create(
        name: 'Awa',
        storeId: 's1',
        phone: '+243810000000',
        whatsapp: '+243810000000',
      );

      // Écriture locale.
      final rows = await db.select(db.customers).get();
      expect(rows, hasLength(1));
      expect(rows.single.id, customer.id);
      expect(rows.single.name, 'Awa');
      expect(rows.single.storeId, 's1');

      // Exactement une entrée File_Sync pour l'entité customer + cet id.
      final pending = await db.select(db.pendingSync).get();
      expect(pending, hasLength(1));
      expect(pending.single.entity, 'customer');
      expect(pending.single.recordId, customer.id);
    });

    test('normalise les champs vides en null (fiche sans WhatsApp valide, R13.4)',
        () async {
      await seedStore('s1', 't1');

      final customer = await repo.create(
        name: '  Bea  ',
        storeId: 's1',
        phone: '   ',
        whatsapp: '',
      );

      expect(customer.name, 'Bea');
      expect(customer.phone, isNull);
      expect(customer.whatsapp, isNull);
      expect(customer.hasWhatsApp, isFalse);
    });

    test('rejette un nom vide', () async {
      await seedStore('s1', 't1');
      expect(
        () => repo.create(name: '   ', storeId: 's1'),
        throwsA(isA<ArgumentError>()),
      );
    });

    test('rejette une Boutique_Active absente', () async {
      expect(
        () => repo.create(name: 'Awa', storeId: ''),
        throwsA(isA<ArgumentError>()),
      );
    });

    test("réutilise l'id stable comme clé de sync (idempotence)", () async {
      await seedStore('s1', 't1');
      final customer = await repo.create(name: 'Awa', storeId: 's1');

      final pending = await db.select(db.pendingSync).get();
      expect(pending.single.recordId, customer.id);
    });
  });

  group('list (R13.2 Boutique_Active / R13.5 Tenant)', () {
    test('retourne uniquement les Clients de la Boutique_Active demandée', () async {
      await seedStore('s1', 't1');
      await seedStore('s2', 't1');
      await repo.create(name: 'Awa', storeId: 's1');
      await repo.create(name: 'Bea', storeId: 's2');

      final list = await repo.list(storeId: 's1', tenantId: 't1');

      expect(list, hasLength(1));
      expect(list.single.name, 'Awa');
    });

    test('isole par Tenant : une autre Boutique/Tenant ne fuit pas (R13.5)',
        () async {
      // Boutique s1 appartient au Tenant t1.
      await seedStore('s1', 't1');
      await repo.create(name: 'Awa', storeId: 's1');

      // Tentative de lecture de s1 avec un autre Tenant → aucun résultat.
      final crossTenant = await repo.list(storeId: 's1', tenantId: 't2');
      expect(crossTenant, isEmpty);
    });

    test('tri déterministe par nom', () async {
      await seedStore('s1', 't1');
      await repo.create(name: 'Zoe', storeId: 's1');
      await repo.create(name: 'Ada', storeId: 's1');
      await repo.create(name: 'Moussa', storeId: 's1');

      final list = await repo.list(storeId: 's1', tenantId: 't1');

      expect(list.map((c) => c.name), ['Ada', 'Moussa', 'Zoe']);
    });

    test('retourne vide si storeId ou tenantId manquant', () async {
      expect(await repo.list(storeId: '', tenantId: 't1'), isEmpty);
      expect(await repo.list(storeId: 's1', tenantId: ''), isEmpty);
    });
  });
}
