import 'dart:convert';
import 'dart:typed_data';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/sync/sync_client.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 22.
///
/// **Property 22 : Ordre push-avant-pull à chaque cycle de synchronisation.**
/// *Pour tout* ensemble de modifications en attente, lorsqu'une synchronisation
/// s'exécute en ligne, l'envoi des modifications locales (`POST /sync/push`)
/// précède STRICTEMENT le téléchargement des mises à jour serveur
/// (`GET /sync/pull`). Lorsque le push échoue, aucun pull n'est tenté
/// (push-only). Hors ligne, aucun appel réseau n'a lieu (File_Sync intacte).
///
/// **Validates: Requirements 17.2**
///
/// Cible sous test : [SyncClient.runCycle] (couche `core/sync`, offline-first,
/// tâche 16.2). On instrumente la couche HTTP avec un adaptateur d'enregistrement
/// ([_RecordingAdapter]) qui capture l'ordre exact des chemins appelés, sans
/// réseau réel. La connectivité est simulée par [_FakeConnectivity].
///
/// Espace d'entrée généré : un ensemble arbitraire de modifications en attente
/// (entités/identifiants variés, éventuellement vide) croisé avec un état de
/// connectivité arbitraire et la barrière `wifiOnly`, ainsi qu'un drapeau
/// d'échec du push. Implémentation PBT : `glados` (100 itérations).

/// Adaptateur HTTP factice : enregistre l'ordre des chemins et renvoie une
/// réponse par requête. Le push peut être forcé en échec (status 500).
class _RecordingAdapter implements HttpClientAdapter {
  _RecordingAdapter({required this.pushFails});

  final bool pushFails;

  /// Chemins appelés, dans l'ordre d'émission.
  final List<String> calls = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls.add(options.path);
    if (options.path == '/sync/push') {
      if (pushFails) {
        return ResponseBody.fromString(
          jsonEncode(const <String, dynamic>{'error': 'boom'}),
          500,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );
      }
      return ResponseBody.fromString(
        jsonEncode(const {'results': <dynamic>[]}),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    // /sync/pull
    return ResponseBody.fromString(
      jsonEncode(const {'changes': <dynamic>[]}),
      200,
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

/// Cas généré : modifications en attente + état réseau + barrière + échec push.
class _SyncCase {
  const _SyncCase({
    required this.pending,
    required this.connectivity,
    required this.wifiOnly,
    required this.pushFails,
  });

  final List<SyncChange> pending;
  final List<ConnectivityResult> connectivity;
  final bool wifiOnly;
  final bool pushFails;

  /// Reproduit la logique de connectivité exploitable de [SyncClient].
  bool get isOnline {
    final online = connectivity.any(
      (s) => s == ConnectivityResult.wifi || s == ConnectivityResult.mobile,
    );
    if (!online) return false;
    if (wifiOnly && !connectivity.contains(ConnectivityResult.wifi)) {
      return false;
    }
    return true;
  }

  @override
  String toString() =>
      '_SyncCase(pending: ${pending.length}, net: $connectivity, '
      'wifiOnly: $wifiOnly, pushFails: $pushFails)';
}

extension _SyncAny on Any {
  /// Une entité de sync arbitraire parmi l'ensemble supporté.
  Generator<SyncEntity> get syncEntity => choose(SyncEntity.values);

  /// Une modification locale arbitraire (entité + id non vide).
  Generator<SyncChange> get syncChange => syncEntity.bind(
        (entity) => letterOrDigits.map(
          (id) => SyncChange(
            entity: entity,
            id: 'rec-$id',
            updatedAt: DateTime.utc(2024),
            data: const {},
          ),
        ),
      );

  /// Un état de connectivité arbitraire (incluant hors ligne et combinés).
  Generator<List<ConnectivityResult>> get connectivityState => choose(const [
        [ConnectivityResult.wifi],
        [ConnectivityResult.mobile],
        [ConnectivityResult.none],
        [ConnectivityResult.wifi, ConnectivityResult.mobile],
      ]);

  /// Cas de synchronisation : ensemble de modifications (éventuellement vide)
  /// croisé avec connectivité, barrière WiFi et échec de push arbitraires.
  /// Un booléen arbitraire.
  Generator<bool> get flag => choose(const [true, false]);

  Generator<_SyncCase> get syncCase => list(syncChange).bind(
        (pending) => connectivityState.bind(
          (net) => flag.bind(
            (wifiOnly) => flag.map(
              (pushFails) => _SyncCase(
                pending: pending,
                connectivity: net,
                wifiOnly: wifiOnly,
                pushFails: pushFails,
              ),
            ),
          ),
        ),
      );
}

void main() {
  Glados<_SyncCase>(
    any.syncCase,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test('Feature: mobile-merchant-suite, Property 22', (testCase) async {
    final adapter = _RecordingAdapter(pushFails: testCase.pushFails);
    final api = ApiClient(baseUrl: 'http://localhost:3000');
    api.dio.httpClientAdapter = adapter;
    final client = SyncClient(
      api,
      connectivity: _FakeConnectivity(testCase.connectivity),
    );

    final outcome = await client.runCycle(
      pending: testCase.pending,
      lastSyncAt: null,
      wifiOnly: testCase.wifiOnly,
    );

    final pushIndex = adapter.calls.indexOf('/sync/push');
    final pullIndex = adapter.calls.indexOf('/sync/pull');

    if (!testCase.isOnline) {
      // Hors ligne : aucun appel réseau, cycle non exécuté, File_Sync intacte.
      expect(outcome.ran, isFalse);
      expect(adapter.calls, isEmpty);
      return;
    }

    // En ligne : un cycle s'exécute.
    expect(outcome.ran, isTrue);

    // Invariant central (Property 22) : si push ET pull sont émis, push précède
    // STRICTEMENT pull. Aucun pull ne peut précéder un push.
    if (pushIndex != -1 && pullIndex != -1) {
      expect(pushIndex, lessThan(pullIndex));
    }
    if (pullIndex != -1) {
      // Un pull n'est jamais émis avant un push (push-avant-pull).
      expect(pullIndex, greaterThan(pushIndex));
    }

    if (testCase.pending.isEmpty) {
      // Rien à pousser : push ne déclenche aucun appel réseau, le pull suit.
      expect(adapter.calls, ['/sync/pull']);
      expect(outcome.failed, isFalse);
    } else if (testCase.pushFails) {
      // Push en échec : push-only, aucun pull tenté, échec silencieux.
      expect(adapter.calls, ['/sync/push']);
      expect(outcome.failed, isTrue);
    } else {
      // Cas nominal : push puis pull, dans cet ordre exact.
      expect(adapter.calls, ['/sync/push', '/sync/pull']);
      expect(outcome.failed, isFalse);
    }
  });
}
