import 'package:connectivity_plus/connectivity_plus.dart';
import '../network/api_client.dart';
import 'sync_models.dart';

/// Client de synchronisation offline-first.
///
/// - `push` : envoie le lot de modifications locales en attente.
/// - `pull` : récupère les changements du serveur depuis le dernier curseur.
/// - `syncIfOnline` : déclenche une sync opportuniste si le réseau est disponible
///   (et conforme à la barrière WiFi, si activée).
class SyncClient {
  SyncClient(this._api, {Connectivity? connectivity})
      : _connectivity = connectivity ?? Connectivity();

  final ApiClient _api;
  final Connectivity _connectivity;

  Future<List<SyncChangeResult>> push(List<SyncChange> changes) async {
    if (changes.isEmpty) return const [];
    final res = await _api.dio.post<Map<String, dynamic>>(
      '/sync/push',
      data: {'changes': changes.map((c) => c.toJson()).toList()},
    );
    final results = (res.data?['results'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>()
        .map(SyncChangeResult.fromJson)
        .toList();
    return results;
  }

  Future<Map<String, dynamic>> pull(DateTime? since) async {
    final res = await _api.dio.get<Map<String, dynamic>>(
      '/sync/pull',
      queryParameters: since != null ? {'since': since.toUtc().toIso8601String()} : null,
    );
    return res.data ?? <String, dynamic>{};
  }

  /// Sync opportuniste : ne fait rien hors ligne ; sur WiFi si [wifiOnly].
  Future<bool> syncIfOnline({
    required List<SyncChange> pending,
    required DateTime? lastSyncAt,
    bool wifiOnly = false,
  }) async {
    final status = await _connectivity.checkConnectivity();
    final online = status.any(
      (s) => s == ConnectivityResult.wifi || s == ConnectivityResult.mobile,
    );
    if (!online) return false;
    if (wifiOnly && !status.contains(ConnectivityResult.wifi)) return false;

    await push(pending);
    await pull(lastSyncAt);
    return true;
  }
}
