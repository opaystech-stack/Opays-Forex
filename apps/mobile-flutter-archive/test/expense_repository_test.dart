import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/expenses/data/expense_repository.dart';
import 'package:opaysbiz/features/expenses/domain/expense_category.dart';
import 'package:opaysbiz/features/expenses/domain/expense_draft.dart';
import 'package:opaysbiz/features/expenses/domain/expense_validator.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart' show DraftField;

/// Tests unitaires du `DriftExpenseRepository` (offline-first, isolation, R1).
///
/// Base Drift en mémoire comme Stockage_Local. Vérifie le patron « écriture
/// locale d'abord puis File_Sync exactement une fois » (R1.1, R1.3),
/// l'attribution Boutique/Tenant via `TenantScope` (R1.4), l'isolation par
/// Cloisonnement des lectures (R1.6), le refus des saisies invalides, et la
/// gestion de l'échec d'écriture locale (R1.10).
void main() {
  late AppDatabase db;
  late DriftExpenseRepository repo;

  const tenant = 'tenant-1';
  const storeA = 'store-a';
  const storeB = 'store-b';

  TenantScope scope({String tenantId = tenant, String storeId = storeA}) =>
      TenantScope(tenantId: tenantId, storeId: storeId);

  ExpenseDraft draft({
    int? amountMinor = 500,
    Currency currency = Currency.usd,
    ExpenseCategory? category = ExpenseCategory.transport,
    String? description = 'Taxi marché',
  }) {
    return ExpenseDraft(
      amountMinor: amountMinor == null
          ? const DraftField<int>.missing()
          : DraftField<int>.present(amountMinor),
      currency: currency,
      category: category == null
          ? const DraftField<ExpenseCategory>.missing()
          : DraftField<ExpenseCategory>.present(category),
      description: description == null
          ? const DraftField<String>.missing()
          : DraftField<String>.present(description),
      supplier: const DraftField<String>.missing(),
    );
  }

  Future<List<PendingSyncData>> pending() => db.select(db.pendingSync).get();

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = DriftExpenseRepository(db, LocalWrite(db));
  });

  tearDown(() async {
    await db.close();
  });

  group('save — écriture local-first + File_Sync (R1.1, R1.3, R1.4)', () {
    test('persiste localement, attribue Tenant/Boutique et enfile une entrée',
        () async {
      final result = await repo.save(draft(), scope());

      expect(result.isSuccess, isTrue);
      final depense = result.depense!;
      expect(depense.tenantId, tenant); // R1.4
      expect(depense.storeId, storeA); // R1.4
      expect(depense.amountMinor, 500);
      expect(depense.currency, Currency.usd);
      expect(depense.category, ExpenseCategory.transport);
      expect(depense.createdAt.isUtc, isTrue); // R1.1

      // Écriture locale (Stockage_Local).
      final rows = await db.select(db.expenses).get();
      expect(rows, hasLength(1));
      expect(rows.single.id, depense.id);
      expect(rows.single.tenantId, tenant);
      expect(rows.single.storeId, storeA);
      expect(rows.single.amountMinor, 500);
      expect(rows.single.currency, 'USD');
      expect(rows.single.category, 'transport');

      // Exactement une entrée File_Sync (entité expense) pour l'enregistrement.
      final queue = await pending();
      expect(queue, hasLength(1)); // R1.3
      expect(queue.single.entity, 'expense');
      expect(queue.single.recordId, depense.id);
      final payload =
          jsonDecode(queue.single.payloadJson) as Map<String, dynamic>;
      expect(payload['tenantId'], tenant);
      expect(payload['storeId'], storeA);
      expect(payload['amountMinor'], 500);
      expect(payload['currency'], 'USD');
      expect(payload['category'], 'transport');
    });

    test('enfile exactement une entrée par Depense (R1.3)', () async {
      await repo.save(draft(amountMinor: 100), scope());
      await repo.save(draft(amountMinor: 200), scope());

      final queue = await pending();
      expect(queue, hasLength(2));
      expect(queue.every((e) => e.entity == 'expense'), isTrue);
      // Identifiants distincts (clé de sync stable par enregistrement).
      expect(queue.map((e) => e.recordId).toSet(), hasLength(2));
    });
  });

  group('save — refus de validation (R1.7, R1.8, R1.9)', () {
    test('montant <= 0 : refus sans écrire ni enfiler (R1.7)', () async {
      final result = await repo.save(draft(amountMinor: 0), scope());

      expect(result.isInvalid, isTrue);
      expect(
        result.errors.any((e) => e.field == ExpenseField.amount),
        isTrue,
      );
      expect(await db.select(db.expenses).get(), isEmpty);
      expect(await pending(), isEmpty);
    });

    test('montant absent : refus sans écrire ni enfiler (R1.7)', () async {
      final result = await repo.save(draft(amountMinor: null), scope());

      expect(result.isInvalid, isTrue);
      expect(await db.select(db.expenses).get(), isEmpty);
      expect(await pending(), isEmpty);
    });

    test('montant au-delà du plafond : refus (R1.8)', () async {
      final result = await repo.save(
        draft(amountMinor: ExpenseValidator.maxAmountMinor + 1),
        scope(),
      );

      expect(result.isInvalid, isTrue);
      expect(await db.select(db.expenses).get(), isEmpty);
    });

    test('catégorie absente : refus (R1.9)', () async {
      final result = await repo.save(draft(category: null), scope());

      expect(result.isInvalid, isTrue);
      expect(
        result.errors.any((e) => e.field == ExpenseField.category),
        isTrue,
      );
      expect(await db.select(db.expenses).get(), isEmpty);
    });
  });

  group('save — portée d\'isolation incomplète (R1.4)', () {
    test('sans Tenant : refus avec message FR, rien persisté', () async {
      final result = await repo.save(draft(), scope(tenantId: ''));

      expect(result.isLocalFailure, isTrue);
      expect(result.message, isNotNull);
      expect(await db.select(db.expenses).get(), isEmpty);
      expect(await pending(), isEmpty);
    });

    test('sans Boutique_Active : refus avec message FR, rien persisté',
        () async {
      final result = await repo.save(draft(), scope(storeId: ''));

      expect(result.isLocalFailure, isTrue);
      expect(result.message, isNotNull);
      expect(await db.select(db.expenses).get(), isEmpty);
      expect(await pending(), isEmpty);
    });
  });

  group('save — échec d\'écriture locale (R1.10)', () {
    test('exception locale ⇒ message FR, aucune entrée File_Sync', () async {
      // Force l'échec d'écriture locale de façon déterministe : on supprime la
      // table `expenses`, l'INSERT lèvera donc une exception captée par `save`.
      await db.customStatement('DROP TABLE expenses');

      final result = await repo.save(draft(), scope());

      expect(result.isLocalFailure, isTrue); // R1.10
      expect(result.message, isNotNull);
      expect(result.depense, isNull);
      // Aucune entrée File_Sync (transaction atomique annulée).
      expect(await pending(), isEmpty);
    });
  });

  group('list — isolation par Cloisonnement (R1.6)', () {
    test('ne retourne que les Depense du Tenant ET de la Boutique_Active',
        () async {
      await repo.save(draft(amountMinor: 100), scope(storeId: storeA));
      await repo.save(draft(amountMinor: 200), scope(storeId: storeB));
      await repo.save(
        draft(amountMinor: 300),
        scope(tenantId: 'autre-tenant', storeId: storeA),
      );

      final listA = await repo.list(scope(storeId: storeA));
      expect(listA, hasLength(1));
      expect(listA.single.amountMinor, 100);
      expect(listA.single.storeId, storeA);
      expect(listA.single.tenantId, tenant);

      final listB = await repo.list(scope(storeId: storeB));
      expect(listB, hasLength(1));
      expect(listB.single.amountMinor, 200);
    });

    test('portée non résolue (Tenant/Boutique manquants) ⇒ liste vide',
        () async {
      await repo.save(draft(), scope());

      expect(await repo.list(scope(tenantId: '')), isEmpty);
      expect(await repo.list(scope(storeId: '')), isEmpty);
    });

    test('retourne toutes les Depense de la Boutique_Active', () async {
      await repo.save(draft(amountMinor: 100), scope());
      await repo.save(draft(amountMinor: 200), scope());

      final list = await repo.list(scope());
      expect(list, hasLength(2));
      expect(
        list.map((d) => d.amountMinor).toSet(),
        {100, 200},
      );
    });
  });
}
