import 'dart:convert';
import 'dart:typed_data';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/sync/conflict_resolver.dart';
import 'package:opaysbiz/core/sync/sync_client.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';

/// Adaptateur HTTP factice qui ENREGISTRE l'ordre des chemins appelés et renvoie
/// une réponse par requête. Permet de prouver l'ordre push-avant-pull (R17.2)
/// de façon hermétique, sans réseau réel.
class _RecordingAdapter implements HttpClientAdapter {
  _RecordingAdapter(this.handler);

  final ({int status, dynamic body}) Function(RequestOptions) handler;

  /// Chemins appelés, dans l'ordre d'émission.
  final List<String> calls = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls.add(options.path);
    final res = handler(options);
    return ResponseBody.fromString(
      jsonEncode(res.body),
      res.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Connectivité factice : retourne un état figé sans plugin natif.
class _FakeConnectivity implements Connectivity {
  _FakeConnectivity(this.results);

  final List<ConnectivityResult> results;

  @override
  Future<List<ConnectivityResult>> checkConnectivity() async => results;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      super.noSuchMethod(invocation);
}

ApiClient _clientWith(HttpClientAdapter adapter) {
  final client = ApiClient(baseUrl: 'http://localhost:3000');
  client.dio.httpClientAdapter = adapter;
  return client;
}

SyncChange _change(SyncEntity entity, String id) => SyncChange(
      entity: entity,
      id: id,
      updatedAt: DateTime.utc(2024),
      data: const {},
    );

void main() {
  final pending = [
    _change(SyncEntity.sale, 's1'),
    _change(SyncEntity.credit, 'cr1'),
  ];

  ({int status, dynamic body}) Function(RequestOptions) handlerFor({
    List<Map<String, dynamic>> pushResults = const [],
    int pushStatus = 200,
    int pullStatus = 200,
  }) {
    return (options) {
      if (options.path == '/sync/push') {
        return (status: pushStatus, body: {'results': pushResults});
      }
      if (options.path == '/sync/pull') {
        return (status: pullStatus, body: {'changes': <dynamic>[]});
      }
      return (status: 404, body: const <String, dynamic>{});
    };
  }

  group('Ordre push-avant-pull (R17.2, Property 22)', () {
    test('push précède pull à chaque cycle en ligne', () async {
      final adapter = _RecordingAdapter(handlerFor());
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
      );

      final outcome = await client.runCycle(pending: pending, lastSyncAt: null);

      expect(outcome.ran, isTrue);
      expect(outcome.failed, isFalse);
      expect(adapter.calls, ['/sync/push', '/sync/pull']);
    });

    test('syncIfOnline conserve l ordre et renvoie true au succès', () async {
      final adapter = _RecordingAdapter(handlerFor());
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.mobile]),
      );

      final ok = await client.syncIfOnline(pending: pending, lastSyncAt: null);

      expect(ok, isTrue);
      expect(adapter.calls, ['/sync/push', '/sync/pull']);
    });
  });

  group('Hors ligne / barrière WiFi (File_Sync intacte)', () {
    test('hors ligne : aucun appel réseau, cycle non exécuté', () async {
      final adapter = _RecordingAdapter(handlerFor());
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.none]),
      );

      final outcome = await client.runCycle(pending: pending, lastSyncAt: null);

      expect(outcome.ran, isFalse);
      expect(adapter.calls, isEmpty);
      expect(
        await client.syncIfOnline(pending: pending, lastSyncAt: null),
        isFalse,
      );
    });

    test('wifiOnly sur réseau mobile : pas de synchronisation', () async {
      final adapter = _RecordingAdapter(handlerFor());
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.mobile]),
      );

      final outcome = await client.runCycle(
        pending: pending,
        lastSyncAt: null,
        wifiOnly: true,
      );

      expect(outcome.ran, isFalse);
      expect(adapter.calls, isEmpty);
    });
  });

  group('Échec silencieux (R17.6)', () {
    test('échec du push : pas de pull, aucune exception remontée', () async {
      final adapter = _RecordingAdapter(handlerFor(pushStatus: 500));
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
      );

      final outcome = await client.runCycle(pending: pending, lastSyncAt: null);

      expect(outcome.ran, isTrue);
      expect(outcome.failed, isTrue);
      expect(adapter.calls, ['/sync/push']); // pull non tenté
    });

    test('échec du pull après push réussi : push conservé, ordre respecté',
        () async {
      final adapter = _RecordingAdapter(
        handlerFor(
          pushResults: [
            {'id': 's1', 'entity': 'sale', 'status': 'applied'},
          ],
          pullStatus: 500,
        ),
      );
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
      );

      final outcome = await client.runCycle(pending: pending, lastSyncAt: null);

      expect(adapter.calls, ['/sync/push', '/sync/pull']);
      expect(outcome.failed, isTrue);
      // Les résultats du push restent exploitables pour purger la File_Sync.
      expect(outcome.pushResults.single.id, 's1');
    });
  });

  group('Résolution de conflits dans le cycle (R17.5)', () {
    test('un conflit de crédit alimente l indicateur de revue', () async {
      final adapter = _RecordingAdapter(
        handlerFor(
          pushResults: [
            {'id': 's1', 'entity': 'sale', 'status': 'applied'},
            {
              'id': 'cr1',
              'entity': 'credit',
              'status': 'conflict',
              'needsReview': true,
            },
          ],
        ),
      );
      final client = SyncClient(
        _clientWith(adapter),
        connectivity: _FakeConnectivity([ConnectivityResult.wifi]),
      );

      final outcome = await client.runCycle(pending: pending, lastSyncAt: null);

      expect(outcome.conflicts, hasLength(1));
      expect(outcome.conflicts.single.entity, SyncEntity.credit);
      expect(outcome.conflicts.single.strategy, ConflictStrategy.keepBoth);
      expect(outcome.needsReviewCount, 1);
    });
  });
}
