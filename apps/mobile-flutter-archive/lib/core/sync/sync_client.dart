import 'package:connectivity_plus/connectivity_plus.dart';
import '../network/api_client.dart';
import 'conflict_resolver.dart';
import 'sync_models.dart';

/// Résultat d'un cycle de synchronisation (push puis pull).
///
/// Capture le déroulé d'un cycle opportuniste afin que la couche appelante
/// (repository de file + indicateur de statut) puisse :
/// - purger les entrées confirmées de la File_Sync ([pushResults]) ;
/// - alimenter l'indicateur de revue non bloquant ([conflicts]) ;
/// - appliquer les mises à jour serveur ([serverChanges]).
///
/// Aucune exception n'est jamais propagée : un échec réseau est représenté par
/// [failed] (échec silencieux, R17.6), la File_Sync restant intacte pour retry
/// (R17.5).
class SyncCycleOutcome {
  const SyncCycleOutcome({
    required this.ran,
    required this.failed,
    this.pushResults = const [],
    this.conflicts = const [],
    this.serverChanges = const {},
  });

  /// `true` si un cycle réseau a effectivement démarré (appareil en ligne).
  final bool ran;

  /// `true` si une étape réseau a échoué (échec silencieux, non bloquant).
  final bool failed;

  /// Résultats renvoyés par `POST /sync/push` (vide si rien à pousser).
  final List<SyncChangeResult> pushResults;

  /// Conflits résolus selon les règles métier (alimentent l'indicateur de revue).
  final List<ConflictResolution> conflicts;

  /// Charge utile renvoyée par `GET /sync/pull` (mises à jour serveur).
  final Map<String, dynamic> serverChanges;

  /// Nombre de conflits nécessitant une revue non bloquante (R17.5).
  int get needsReviewCount =>
      conflicts.where((c) => c.needsReview).length;

  /// Cycle non exécuté car l'appareil est hors ligne (File_Sync intacte).
  static const SyncCycleOutcome offline =
      SyncCycleOutcome(ran: false, failed: false);
}

/// Client de synchronisation offline-first.
///
/// - `push` : envoie le lot de modifications locales en attente.
/// - `pull` : récupère les changements du serveur depuis le dernier curseur.
/// - `runCycle` : exécute un cycle complet **push-avant-pull** (R17.2), résout
///   les conflits (règles métier) et n'échoue jamais bruyamment (R17.6).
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

  /// Exécute un cycle de synchronisation complet en garantissant l'ordre
  /// **push-avant-pull** (R17.2, Property 22) et l'échec silencieux (R17.6).
  ///
  /// Déroulé :
  /// 1. Vérifie la connectivité (et la barrière WiFi le cas échéant) ; hors
  ///    ligne → [SyncCycleOutcome.offline], File_Sync intacte.
  /// 2. `POST /sync/push` des modifications locales en attente (ordre FIFO
  ///    fourni par l'appelant).
  /// 3. **Seulement après** la réponse du push, `GET /sync/pull?since=...`.
  /// 4. Résout les conflits renvoyés par le push selon les règles métier.
  ///
  /// Toute erreur réseau est absorbée : la méthode ne lève jamais d'exception et
  /// renvoie un [SyncCycleOutcome] décrivant ce qui a pu être réalisé. Les
  /// modifications non confirmées restent en file pour retry (R17.5).
  Future<SyncCycleOutcome> runCycle({
    required List<SyncChange> pending,
    required DateTime? lastSyncAt,
    bool wifiOnly = false,
  }) async {
    if (!await _isOnline(wifiOnly: wifiOnly)) {
      return SyncCycleOutcome.offline;
    }

    // Étape 1 — PUSH d'abord (upload des modifications locales).
    List<SyncChangeResult> pushResults;
    try {
      pushResults = await push(pending);
    } catch (_) {
      // Le push a échoué : rien n'est confirmé, on n'enchaîne pas sur le pull.
      return const SyncCycleOutcome(ran: true, failed: true);
    }

    // Étape 2 — PULL ensuite (download des mises à jour serveur), strictement
    // après que le push a abouti. Un échec de pull n'invalide pas le push.
    var failed = false;
    var serverChanges = <String, dynamic>{};
    try {
      serverChanges = await pull(lastSyncAt);
    } catch (_) {
      failed = true;
    }

    final conflicts = ConflictResolver.resolve(pushResults);
    return SyncCycleOutcome(
      ran: true,
      failed: failed,
      pushResults: pushResults,
      conflicts: conflicts,
      serverChanges: serverChanges,
    );
  }

  /// Sync opportuniste : ne fait rien hors ligne ; sur WiFi si [wifiOnly].
  ///
  /// Conserve l'ordre push-avant-pull en déléguant à [runCycle]. Renvoie `true`
  /// si un cycle a été exécuté sans échec réseau, `false` sinon (hors ligne ou
  /// échec silencieux) — la File_Sync restant alors intacte pour retry.
  Future<bool> syncIfOnline({
    required List<SyncChange> pending,
    required DateTime? lastSyncAt,
    bool wifiOnly = false,
  }) async {
    final outcome = await runCycle(
      pending: pending,
      lastSyncAt: lastSyncAt,
      wifiOnly: wifiOnly,
    );
    return outcome.ran && !outcome.failed;
  }

  /// Détecte une connectivité exploitable, en respectant la barrière WiFi.
  Future<bool> _isOnline({required bool wifiOnly}) async {
    final status = await _connectivity.checkConnectivity();
    final online = status.any(
      (s) => s == ConnectivityResult.wifi || s == ConnectivityResult.mobile,
    );
    if (!online) return false;
    if (wifiOnly && !status.contains(ConnectivityResult.wifi)) return false;
    return true;
  }
}
