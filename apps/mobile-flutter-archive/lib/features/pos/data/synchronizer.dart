import '../../../core/sync/sync_client.dart';
import '../../../core/sync/sync_models.dart';

/// Abstraction de synchronisation (injectable pour les tests).
///
/// Permet de déclencher l'envoi des modifications locales en attente sans coupler
/// l'UI au transport réseau réel.
// ignore: one_member_abstracts
abstract class Synchronizer {
  /// Tente d'envoyer les modifications en attente.
  ///
  /// Renvoie `true` si la synchronisation a abouti (appareil en ligne), `false`
  /// si l'appareil est hors ligne (les modifications restent en file).
  Future<bool> flush(List<SyncChange> pending);
}

/// Implémentation réseau réelle, fondée sur [SyncClient] (push + pull opportunistes).
class NetworkSynchronizer implements Synchronizer {
  const NetworkSynchronizer(this._sync);

  final SyncClient _sync;

  @override
  Future<bool> flush(List<SyncChange> pending) {
    return _sync.syncIfOnline(pending: pending, lastSyncAt: null);
  }
}
