import 'dart:convert';
import 'dart:typed_data';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_client.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/core/sync/sync_queue_repository.dart';

/// Test de performance de synchronisation offline → online.
///
/// **Objectif (steering offline-first, R17.2)** : prouver que la
/// synchronisation de **1000 transactions** locales accumulées hors-ligne
/// s'effectue en **moins de 30 s sur un réseau 3G throttlé**, via le chemin réel
/// `File_Sync` → `SyncQueueRepository` (lecture FIFO + batching) → `SyncClient`
/// (cycle push-avant-pull) → purge des entrées confirmées.
///
/// ## Pourquoi un modèle de latence déterministe (et non un vrai sleep)
/// Un test qui dormirait réellement ~13 s serait lent et, surtout, flaky en CI
/// (la mesure au mur dépend de la charge de la machine). On modélise donc le
/// coût réseau de façon **déterministe et reproductible** : l'adaptateur HTTP
/// factice ([_Throttled3gAdapter]) ne dort pas — il **comptabilise** le temps
/// réseau simulé de chaque requête selon un modèle 3G documenté, à partir de la
/// taille réelle des charges utiles sérialisées. L'assertion porte sur ce temps
/// simulé, qui est une fonction pure des données et du batching : même résultat
/// à chaque exécution, sur n'importe quelle machine.
///
/// ## Modèle 3G throttlé (conservateur / généreux côté échec)
/// - **Débit utile** : 50 KB/s (≈ 400 kbps), bas de gamme d'un lien 3G en RDC.
///   50 KB/s = 50 octets/ms.
/// - **Latence aller-retour de base** : 300 ms par requête HTTP (RTT 3G typique).
/// - **Pas de compression supposée** : on facture la taille JSON brute du corps
///   (le pire cas ; en production le gzip réduit encore la donnée), ce qui rend
///   le modèle généreux du point de vue de l'échec (s'il passe ici, il passe a
///   fortiori en réel).
/// - **Coût d'une requête** : `300 ms + tailleCorpsOctets / 50` ms.
///
/// Le push est batché (100 changements / lot → 10 cycles push+pull), comme le
/// prescrit le steering (« Batching + compression pour économiser la data »).
void main() {
  // ----- Paramètres du scénario -----
  const totalTransactions = 1000;
  const batchSize = 100;
  const budgetMs = 30 * 1000; // 30 s (R17.2 / steering offline-first)

  // ----- Modèle de latence 3G throttlé (déterministe) -----
  const throughputBytesPerMs = 50; // 50 KB/s ≈ 400 kbps
  const baseRttMs = 300; // RTT 3G par requête

  late AppDatabase db;
  late LocalWrite localWrite;
  late SyncQueueRepository queue;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    localWrite = LocalWrite(db);
    queue = SyncQueueRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  test(
    'synchronise 1000 transactions en < 30 s sur 3G throttlé (modèle simulé)',
    () async {
      // 1) Amorçage : 1000 changements représentatifs (ventes) accumulés
      //    hors-ligne dans la File_Sync via le helper offline-first réel.
      final changes = List.generate(totalTransactions, (i) {
        final id = 'perf-${i.toString().padLeft(4, '0')}';
        return SyncChange(
          entity: SyncEntity.sale,
          id: id,
          updatedAt: DateTime.utc(2024).add(Duration(seconds: i)),
          // Charge utile réaliste d'une vente (montants en sous-unité + lignes).
          data: {
            'storeId': 'store-001',
            'tenantId': 'tenant-001',
            'saleType': 'MANUAL',
            'paymentMethod': 'cash',
            'currency': 'CDF',
            'totalMinor': 150000 + i,
            'lines': [
              {'productId': 'p-$i', 'qty': 2, 'unitPriceMinor': 75000},
            ],
          },
        );
      });
      // Une seule transaction Drift pour enfiler les 1000 entrées rapidement.
      await localWrite.commit(write: () async {}, changes: changes);
      expect(await queue.count(), totalTransactions);

      // 2) Réseau 3G simulé : l'adaptateur facture le temps réseau sans dormir.
      final adapter = _Throttled3gAdapter(
        throughputBytesPerMs: throughputBytesPerMs,
        baseRttMs: baseRttMs,
      );
      final api = ApiClient(baseUrl: 'http://localhost:3000');
      api.dio.httpClientAdapter = adapter;
      final client = SyncClient(
        api,
        connectivity: _FakeConnectivity(const [ConnectivityResult.mobile]),
      );

      // 3) Boucle de synchronisation : lecture FIFO bornée (batching) → cycle
      //    push-avant-pull → purge des confirmés, jusqu'à vidange de la file.
      var cycles = 0;
      final wall = Stopwatch()..start();
      while (await queue.count() > 0) {
        final batch = await queue.pending(limit: batchSize);
        final outcome = await client.runCycle(
          pending: batch.map((e) => e.change).toList(growable: false),
          lastSyncAt: null,
        );
        expect(outcome.ran, isTrue);
        expect(outcome.failed, isFalse);
        await queue.purgeConfirmed(pushed: batch, results: outcome.pushResults);
        cycles++;
        // Garde-fou anti-boucle infinie (au plus un cycle par lot).
        expect(cycles, lessThanOrEqualTo(totalTransactions ~/ batchSize + 1));
      }
      wall.stop();

      // 4) Toute la File_Sync a été confirmée et purgée.
      expect(await queue.count(), 0);
      expect(cycles, (totalTransactions / batchSize).ceil());

      // 5) Assertion clé : le temps réseau 3G **simulé** tient dans le budget.
      final simulatedMs = adapter.simulatedNetworkMs;
      expect(
        simulatedMs,
        lessThan(budgetMs),
        reason: 'Sync de $totalTransactions transactions modélisée à '
            '${simulatedMs}ms sur 3G (budget ${budgetMs}ms).',
      );

      // Trace utile (le temps mur réel est trivialement bas : aucun sleep réel).
      // ignore: avoid_print
      print(
        'Sync perf — $totalTransactions tx, $cycles cycles : '
        '3G simulé=${simulatedMs}ms, mur réel=${wall.elapsedMilliseconds}ms.',
      );
    },
  );
}

/// Adaptateur HTTP factice modélisant un lien 3G throttlé **sans dormir**.
///
/// Pour chaque requête, il :
/// - lit la taille réelle du corps sérialisé (push) pour facturer le transfert ;
/// - ajoute la latence aller-retour de base ;
/// - cumule ce coût dans [simulatedNetworkMs] (temps réseau total simulé) ;
/// - renvoie pour `/sync/push` un résultat `applied` par changement reçu (afin
///   que la purge de la File_Sync confirme bien chaque entrée), et pour
///   `/sync/pull` une charge vide.
class _Throttled3gAdapter implements HttpClientAdapter {
  _Throttled3gAdapter({
    required this.throughputBytesPerMs,
    required this.baseRttMs,
  });

  final int throughputBytesPerMs;
  final int baseRttMs;

  /// Temps réseau total simulé, cumulé sur toutes les requêtes (ms).
  int simulatedNetworkMs = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Collecte des octets du corps de requête (push) pour mesurer la charge.
    final bodyBytes = <int>[];
    if (requestStream != null) {
      await for (final chunk in requestStream) {
        bodyBytes.addAll(chunk);
      }
    }

    // Coût réseau simulé : RTT de base + temps de transfert de la charge utile.
    simulatedNetworkMs += baseRttMs + (bodyBytes.length ~/ throughputBytesPerMs);

    if (options.path == '/sync/push') {
      // Échoue le moins possible : on confirme chaque changement poussé en
      // renvoyant un résultat `applied` portant son (id, entity).
      final body = bodyBytes.isEmpty
          ? const <String, dynamic>{}
          : jsonDecode(utf8.decode(bodyBytes)) as Map<String, dynamic>;
      final pushed = (body['changes'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      final results = pushed
          .map(
            (c) => {
              'id': c['id'],
              'entity': c['entity'],
              'status': 'applied',
            },
          )
          .toList();
      return _json({'results': results});
    }

    // /sync/pull : aucune mise à jour serveur dans ce scénario de performance.
    return _json(const {'changes': <dynamic>[]});
  }

  ResponseBody _json(Object body) => ResponseBody.fromString(
        jsonEncode(body),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  void close({bool force = false}) {}
}

/// Connectivité factice : renvoie un état figé sans plugin natif.
class _FakeConnectivity implements Connectivity {
  _FakeConnectivity(this.results);

  final List<ConnectivityResult> results;

  @override
  Future<List<ConnectivityResult>> checkConnectivity() async => results;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
