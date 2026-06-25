import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
// Les classes-lignes Drift `Credit` / `CreditPayment` entrent en collision avec
// les entités domain du même nom : on masque les noms générés côté import.
import 'package:opaysbiz/core/db/app_database.dart' hide Credit, CreditPayment;
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/data/credits_repository.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';

/// Tests unitaires du `CreditsRepository` (offline-first, isolation, R14/R15).
///
/// Utilise une base Drift en mémoire comme Stockage_Local. Vérifie le patron
/// « écriture locale puis File_Sync », l'attribution Boutique/Tenant, le calcul
/// du solde via CreditMath, l'isolation par Boutique_Active et le rejet des
/// montants invalides.
void main() {
  late AppDatabase db;
  late CreditsRepository repo;

  const storeA = 'store-a';
  const tenant = 'tenant-1';

  CreditsRepository repoFor({String storeId = storeA, String tenantId = tenant}) {
    return CreditsRepository(
      db,
      LocalWrite(db),
      activeStoreId: storeId,
      tenantId: tenantId,
    );
  }

  Future<List<PendingSyncData>> pending() => db.select(db.pendingSync).get();

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = repoFor();
  });

  tearDown(() async {
    await db.close();
  });

  group('create (R14.1, R14.2, R14.3, R14.5)', () {
    test('persiste localement, attribue Boutique/Tenant et enfile une entrée',
        () async {
      final credit = await repo.create(
        customerId: 'cust-1',
        principalMinor: 50000,
        currency: Currency.usd,
      );

      // Écriture locale.
      final rows = await db.select(db.credits).get();
      expect(rows, hasLength(1));
      expect(rows.single.id, credit.id);
      expect(rows.single.customerId, 'cust-1');
      expect(rows.single.storeId, storeA); // R14.5
      expect(rows.single.principalMinor, 50000);
      expect(rows.single.currency, 'USD');

      // Exactement une entrée File_Sync pour l'enregistrement (entité credit).
      final queue = await pending();
      expect(queue, hasLength(1));
      expect(queue.single.entity, 'credit');
      expect(queue.single.recordId, credit.id);
      final payload = jsonDecode(queue.single.payloadJson) as Map<String, dynamic>;
      expect(payload['tenantId'], tenant); // R14.2
      expect(payload['storeId'], storeA);
      expect(payload['principalMinor'], 50000);
    });

    test('rejette un montant <= 0 sans écrire ni enfiler (R14.3)', () async {
      expect(
        () => repo.create(
          customerId: 'cust-1',
          principalMinor: 0,
          currency: Currency.usd,
        ),
        throwsA(isA<CreditMathException>()),
      );

      expect(await db.select(db.credits).get(), isEmpty);
      expect(await pending(), isEmpty);
    });

    test('rejette un client manquant', () async {
      expect(
        () => repo.create(
          customerId: '   ',
          principalMinor: 1000,
          currency: Currency.usd,
        ),
        throwsA(isA<CreditMathException>()),
      );
      expect(await db.select(db.credits).get(), isEmpty);
    });
  });

  group('list / detail (R15.1, R15.2, R15.4, isolation)', () {
    test('liste les crédits de la Boutique_Active avec solde recalculé',
        () async {
      final c = await repo.create(
        customerId: 'cust-1',
        principalMinor: 30000,
        currency: Currency.usd,
      );
      await repo.addPayment(creditId: c.id, amountMinor: 10000);

      final credits = await repo.list();
      expect(credits, hasLength(1));
      expect(credits.single.payments, hasLength(1));
      // Solde restant = 30000 - 10000 (R15.4).
      expect(CreditMath.balanceOf(credits.single), 20000);
    });

    test("n'expose pas les crédits d'une autre Boutique (isolation)", () async {
      await repo.create(
        customerId: 'cust-1',
        principalMinor: 30000,
        currency: Currency.usd,
      );

      final other = repoFor(storeId: 'store-b');
      expect(await other.list(), isEmpty);
      // detail d'un crédit d'une autre boutique => null.
      final mine = (await repo.list()).single;
      expect(await other.detail(mine.id), isNull);
    });

    test('detail retourne le crédit avec historique des remboursements',
        () async {
      final c = await repo.create(
        customerId: 'cust-1',
        principalMinor: 30000,
        currency: Currency.usd,
      );
      await repo.addPayment(creditId: c.id, amountMinor: 5000);
      await repo.addPayment(creditId: c.id, amountMinor: 7000);

      final detail = await repo.detail(c.id);
      expect(detail, isNotNull);
      expect(detail!.payments, hasLength(2));
      expect(CreditMath.balanceOf(detail), 18000);
    });
  });

  group('addPayment (R15.3, R15.4, R15.5)', () {
    test('persiste le remboursement et enfile une entrée credit_payment',
        () async {
      final c = await repo.create(
        customerId: 'cust-1',
        principalMinor: 20000,
        currency: Currency.usd,
      );

      final updated = await repo.addPayment(creditId: c.id, amountMinor: 8000);
      expect(CreditMath.balanceOf(updated), 12000);

      final payments = await db.select(db.creditPayments).get();
      expect(payments, hasLength(1));
      expect(payments.single.amountMinor, 8000);
      expect(payments.single.creditId, c.id);

      // 1 entrée credit + 1 entrée credit_payment.
      final queue = await pending();
      expect(queue.where((e) => e.entity == 'credit_payment'), hasLength(1));
      expect(queue, hasLength(2));
    });

    test('rejette un remboursement supérieur au solde sans modifier (R15.5)',
        () async {
      final c = await repo.create(
        customerId: 'cust-1',
        principalMinor: 10000,
        currency: Currency.usd,
      );

      expect(
        () => repo.addPayment(creditId: c.id, amountMinor: 15000),
        throwsA(isA<CreditMathException>()),
      );

      // Aucun remboursement persisté ; solde inchangé.
      expect(await db.select(db.creditPayments).get(), isEmpty);
      final detail = await repo.detail(c.id);
      expect(CreditMath.balanceOf(detail!), 10000);
      // Seule l'entrée de création reste en file.
      expect(await pending(), hasLength(1));
    });

    test('rejette un remboursement sur un crédit introuvable', () async {
      expect(
        () => repo.addPayment(creditId: 'inconnu', amountMinor: 1000),
        throwsA(isA<CreditMathException>()),
      );
    });
  });
}
