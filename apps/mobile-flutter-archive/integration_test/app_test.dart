import 'dart:convert';
import 'dart:typed_data';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_client.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/core/sync/sync_queue_repository.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/admin/stores/data/store_local_source.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';
import 'package:opaysbiz/features/credits/data/credits_repository.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';
import 'package:opaysbiz/features/pos/application/pos_controller.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';
import 'package:opaysbiz/features/pos/data/synchronizer.dart';
import 'package:opaysbiz/main.dart';

/// Faux dépôt d'authentification : accepte toute saisie et renvoie un jeton local.
/// Permet de jouer le scénario sans backend (offline-first).
class _FakeAuthRepository implements AuthRepository {
  @override
  Future<String> register(RegisterInput input) async {
    return 'fake-token';
  }

  @override
  Future<String> login({required String phone, required String password}) async {
    return 'fake-token';
  }

  @override
  Future<bool> hasValidSession() async => false;

  @override
  Future<void> logout() async {}
}

/// Faux synchroniseur : simule un serveur joignable (la file est vidée avec succès).
class _FakeSynchronizer implements Synchronizer {
  int flushCount = 0;

  @override
  Future<bool> flush(List<SyncChange> pending) async {
    flushCount++;
    return true;
  }
}

/// Synchroniseur hors-ligne : simule l'absence de réseau (les modifications restent en file).
class _OfflineSynchronizer implements Synchronizer {
  @override
  Future<bool> flush(List<SyncChange> pending) async => false;
}

/// Adaptateur HTTP « enregistreur » du cycle de synchronisation réel.
///
/// Remplace le réseau par un faux serveur déterministe et hermétique :
/// - enregistre l'ordre exact des chemins appelés ([calls]) afin de prouver le
///   patron **push-avant-pull** (R17.2) ;
/// - répond à `POST /sync/push` en confirmant (`applied`) les enregistrements
///   dont l'`id` figure dans [confirmIds] (ou tous si `null`), et en marquant
///   les autres `conflict` (donc conservés en File_Sync pour retry — R17.5) ;
/// - répond à `GET /sync/pull` par un lot vide (aucune mise à jour serveur).
class _RecordingSyncAdapter implements HttpClientAdapter {
  _RecordingSyncAdapter({this.confirmIds});

  /// Identifiants à confirmer (`applied`). `null` ⇒ tout est confirmé.
  final Set<String>? confirmIds;

  /// Chemins appelés, dans l'ordre d'émission.
  final List<String> calls = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls.add(options.path);

    var status = 200;
    dynamic body = const <String, dynamic>{};

    if (options.path == '/sync/push') {
      final data = (options.data as Map<String, dynamic>?) ?? const {};
      final changes =
          (data['changes'] as List<dynamic>? ?? const []).cast<Map<String, dynamic>>();
      final results = <Map<String, dynamic>>[];
      for (final change in changes) {
        final id = change['id'] as String;
        final confirmed = confirmIds == null || confirmIds!.contains(id);
        results.add({
          'id': id,
          'entity': change['entity'],
          'status': confirmed ? 'applied' : 'conflict',
          'needsReview': !confirmed,
        });
      }
      body = {'results': results};
    } else if (options.path == '/sync/pull') {
      body = {'changes': <dynamic>[]};
    } else {
      status = 404;
    }

    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Connectivité factice : état figé (sans plugin natif) pour piloter hors-ligne
/// / en-ligne de façon déterministe.
class _FakeConnectivity implements Connectivity {
  _FakeConnectivity(this.results);

  final List<ConnectivityResult> results;

  @override
  Future<List<ConnectivityResult>> checkConnectivity() async => results;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Construit un [ApiClient] dont le transport HTTP est l'adaptateur fourni
/// (aucun réseau réel ; le stockage sécurisé indisponible est toléré).
ApiClient _apiWith(HttpClientAdapter adapter) {
  final client = ApiClient(baseUrl: 'http://localhost:3000');
  client.dio.httpClientAdapter = adapter;
  return client;
}

/// Exécute exactement un cycle de synchronisation offline-first complet sur la
/// File_Sync de [db] : lecture FIFO → `runCycle` (push-avant-pull) → purge des
/// seuls éléments confirmés (les non confirmés restent pour retry, R17.5).
Future<SyncCycleOutcome> _syncOnce(AppDatabase db, SyncClient client) async {
  final queue = SyncQueueRepository(db);
  final pushed = await queue.pending();
  final outcome = await client.runCycle(
    pending: pushed.map((e) => e.change).toList(growable: false),
    lastSyncAt: null,
  );
  await queue.purgeConfirmed(pushed: pushed, results: outcome.pushResults);
  return outcome;
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  Future<void> pumpApp(WidgetTester tester, Synchronizer synchronizer) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          synchronizerProvider.overrideWithValue(synchronizer),
        ],
        child: const OpaysBizApp(),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> login(WidgetTester tester) async {
    await tester.enterText(find.byKey(const Key('login_phone')), '+243800000000');
    await tester.enterText(
      find.byKey(const Key('login_password')),
      'motdepasse123',
    );
    await tester.tap(find.byKey(const Key('login_submit')));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'flux complet : connexion, panier, vente offline puis synchronisation',
    (tester) async {
      await pumpApp(tester, _FakeSynchronizer());

      // 1) Connexion → redirection vers la caisse.
      expect(find.byKey(const Key('login_submit')), findsOneWidget);
      await login(tester);
      expect(find.byKey(const Key('cart_total')), findsOneWidget);

      // 2) Ajout de produits au panier.
      await tester.tap(find.byKey(const Key('add_demo-1')));
      await tester.tap(find.byKey(const Key('add_demo-1')));
      await tester.tap(find.byKey(const Key('add_demo-2')));
      await tester.pump();
      // Total attendu : 2×2500 + 1×4500 = 9500 → "95.00 USD".
      expect(find.text('Total: 95.00 USD'), findsOneWidget);

      // 3) Création de la vente EN MODE HORS-LIGNE (persistée localement + mise en file).
      await tester.tap(find.byKey(const Key('validate_sale')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('sale_confirmation')), findsOneWidget);
      expect(find.text('En attente: 1'), findsOneWidget);

      // 4) Déclenchement de la synchronisation (serveur joignable) → file vidée.
      await tester.tap(find.byKey(const Key('sync_button')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 0'), findsOneWidget);
      expect(find.byKey(const Key('sync_status')), findsOneWidget);
      expect(find.text('Synchronise'), findsOneWidget);
    },
  );

  testWidgets(
    'hors-ligne : la vente reste en file tant que le reseau est indisponible',
    (tester) async {
      await pumpApp(tester, _OfflineSynchronizer());
      await login(tester);

      await tester.tap(find.byKey(const Key('add_demo-3')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('validate_sale')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 1'), findsOneWidget);

      // Sync hors-ligne : la modification reste en attente.
      await tester.tap(find.byKey(const Key('sync_button')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 1'), findsOneWidget);
      expect(
        find.textContaining('Hors ligne'),
        findsOneWidget,
      );
    },
  );

  // ---------------------------------------------------------------------------
  // Tâche 19.2 — Tests d'intégration offline-first au niveau des repositories
  // réels (SalesRepository, CreditsRepository, SyncClient, SyncQueueRepository,
  // StoreSelectorController), adossés à une base Drift EN MÉMOIRE et à un réseau
  // ENREGISTREUR déterministe. Couvre :
  //   - parcours vente hors-ligne → File_Sync → synchronisation au retour réseau
  //     (push-avant-pull, purge des confirmés) ;
  //   - création de crédit + remboursement hors-ligne, puis sync avec retry des
  //     modifications non confirmées ;
  //   - bascule de Boutique_Active scopant les données affichées.
  // _Requirements: 17.1, 17.2, 17.4, 17.5_
  // ---------------------------------------------------------------------------
  group('offline-first — cycle complet vente / crédit / boutique (R17)', () {
    const tenant = 'tenant-itest';

    testWidgets(
      'vente hors-ligne persistée + File_Sync, puis sync au retour réseau '
      '(push-avant-pull, purge des confirmés)',
      (tester) async {
        final db = AppDatabase(NativeDatabase.memory());
        try {
          const store = 'store-itest';
          final sales = SalesRepository(db, LocalWrite(db));

          // 1) Vente confirmée enregistrée HORS-LIGNE (aucune dépendance réseau,
          //    R17.1/R17.4) : 2×2500 + 1×4500 = 9500.
          final draft = SaleDraft(
            lines: const [
              CartLine(
                productId: 'prod-1',
                name: 'Pagne',
                unitPriceMinor: 2500,
                quantity: 2,
              ),
              CartLine(
                productId: 'prod-2',
                name: 'Perles',
                unitPriceMinor: 4500,
                quantity: 1,
              ),
            ],
            currency: Currency.usd,
            saleType: SaleType.manual,
          );
          final result = await sales.commitConfirmedSale(
            draft,
            tenantId: tenant,
            storeId: store,
          );

          // Persistance locale immédiate (source de vérité primaire).
          final saleRow = await (db.select(db.sales)
                ..where((t) => t.id.equals(result.saleId)))
              .getSingle();
          expect(saleRow.storeId, store);
          expect(saleRow.totalMinor, 9500);
          // Décrément immédiat : un StockMovement OUT par produit vendu.
          expect(await db.select(db.stockMovements).get(), hasLength(2));

          // File_Sync : 1 vente + 2 mouvements = 3 entrées en attente.
          final queue = SyncQueueRepository(db);
          expect(await queue.count(), 3);

          // 2) Hors-ligne : aucun cycle réseau, File_Sync intacte (retry, R17.5).
          final offlineAdapter = _RecordingSyncAdapter();
          final offlineOutcome = await _syncOnce(
            db,
            SyncClient(
              _apiWith(offlineAdapter),
              connectivity: _FakeConnectivity([ConnectivityResult.none]),
            ),
          );
          expect(offlineOutcome.ran, isFalse);
          expect(offlineAdapter.calls, isEmpty);
          expect(await queue.count(), 3);

          // 3) Retour réseau : ordre push-avant-pull (R17.2) puis purge des
          //    entrées confirmées → File_Sync vidée.
          final onlineAdapter = _RecordingSyncAdapter();
          final onlineOutcome = await _syncOnce(
            db,
            SyncClient(
              _apiWith(onlineAdapter),
              connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
            ),
          );
          expect(onlineOutcome.ran, isTrue);
          expect(onlineOutcome.failed, isFalse);
          expect(onlineAdapter.calls, ['/sync/push', '/sync/pull']);
          expect(await queue.count(), 0);
        } finally {
          await db.close();
        }
      },
    );

    testWidgets(
      'création crédit + remboursement hors-ligne, puis sync avec retry des '
      'modifications non confirmées',
      (tester) async {
        final db = AppDatabase(NativeDatabase.memory());
        try {
          const store = 'store-itest';
          final credits = CreditsRepository(
            db,
            LocalWrite(db),
            activeStoreId: store,
            tenantId: tenant,
          );

          // Création + remboursement HORS-LIGNE : solde = 30000 - 10000 = 20000.
          final credit = await credits.create(
            customerId: 'cust-1',
            principalMinor: 30000,
            currency: Currency.usd,
          );
          final updated =
              await credits.addPayment(creditId: credit.id, amountMinor: 10000);
          expect(CreditMath.balanceOf(updated), 20000);

          // Persistance locale + 2 entrées File_Sync (credit + credit_payment).
          expect(await db.select(db.credits).get(), hasLength(1));
          expect(await db.select(db.creditPayments).get(), hasLength(1));
          final queue = SyncQueueRepository(db);
          expect(await queue.count(), 2);

          // Hors-ligne : File_Sync intacte (R17.5).
          await _syncOnce(
            db,
            SyncClient(
              _apiWith(_RecordingSyncAdapter()),
              connectivity: _FakeConnectivity([ConnectivityResult.none]),
            ),
          );
          expect(await queue.count(), 2);

          // Retour réseau : seul le crédit est confirmé ; le remboursement
          //  revient en conflit → conservé en File_Sync pour retry.
          final partialAdapter = _RecordingSyncAdapter(confirmIds: {credit.id});
          final partialOutcome = await _syncOnce(
            db,
            SyncClient(
              _apiWith(partialAdapter),
              connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
            ),
          );
          expect(partialAdapter.calls, ['/sync/push', '/sync/pull']);
          expect(partialOutcome.needsReviewCount, 1);
          expect(await queue.count(), 1);
          final remaining = await queue.pendingChanges();
          expect(remaining.single.entity, SyncEntity.creditPayment);

          // Cycle suivant : le remboursement est confirmé → File_Sync vidée
          // (la modification non confirmée a bien été retentée puis purgée).
          await _syncOnce(
            db,
            SyncClient(
              _apiWith(_RecordingSyncAdapter()),
              connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
            ),
          );
          expect(await queue.count(), 0);
        } finally {
          await db.close();
        }
      },
    );

    testWidgets(
      'la bascule de Boutique_Active scope les données (isolation multi-boutique)',
      (tester) async {
        final db = AppDatabase(NativeDatabase.memory());
        try {
          final now = DateTime.utc(2024);
          await db.into(db.stores).insert(
                StoresCompanion.insert(
                  id: 'store-a',
                  name: 'Boutique A',
                  tenantId: tenant,
                  updatedAt: now,
                ),
              );
          await db.into(db.stores).insert(
                StoresCompanion.insert(
                  id: 'store-b',
                  name: 'Boutique B',
                  tenantId: tenant,
                  updatedAt: now,
                ),
              );

          final controller = StoreSelectorController(
            localSource: DriftStoreLocalSource(db),
            tenantId: tenant,
          );
          await controller.load();
          expect(controller.state.hasMultipleStores, isTrue);
          // Ordre alphabétique → "Boutique A" active par défaut.
          expect(controller.state.activeStoreId, 'store-a');

          CreditsRepository creditsFor(String storeId) => CreditsRepository(
                db,
                LocalWrite(db),
                activeStoreId: storeId,
                tenantId: tenant,
              );

          // Crédit créé dans la Boutique_Active courante (A).
          await creditsFor(controller.state.activeStoreId!).create(
            customerId: 'cust-a',
            principalMinor: 10000,
            currency: Currency.usd,
          );

          // Bascule vers la Boutique B (purement locale, R17.4 : pas de réseau).
          controller.selectStore('store-b');
          expect(controller.state.activeStoreId, 'store-b');
          await creditsFor(controller.state.activeStoreId!).create(
            customerId: 'cust-b',
            principalMinor: 20000,
            currency: Currency.usd,
          );

          // Chaque Boutique ne voit QUE ses propres crédits (scoping/isolation).
          final aList = await creditsFor('store-a').list();
          final bList = await creditsFor('store-b').list();
          expect(aList, hasLength(1));
          expect(aList.single.storeId, 'store-a');
          expect(aList.single.principalMinor, 10000);
          expect(bList, hasLength(1));
          expect(bList.single.storeId, 'store-b');
          expect(bList.single.principalMinor, 20000);

          controller.dispose();
        } finally {
          await db.close();
        }
      },
    );
  });
}
