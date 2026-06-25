import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'sync_status.dart';

/// Contrôleur (couche `application`) de l'indicateur de statut de
/// synchronisation **non bloquant** (R17.3).
///
/// Il ne touche jamais la base ni le réseau directement : il reçoit des faits
/// (connectivité, nombre d'éléments en file, début/fin de cycle de sync) depuis
/// la couche `core/sync` et expose un [SyncStatusState] observable par l'UI.
/// Aucune méthode ne bloque ni n'attend : le badge est purement réactif, dans le
/// respect strict de l'offline-first (jamais de « connexion requise »).
class SyncStatusController extends StateNotifier<SyncStatusState> {
  SyncStatusController([SyncStatusState? initial])
      : super(initial ?? SyncStatusState.initial);

  /// Met à jour le nombre de modifications locales en attente dans la File_Sync.
  ///
  /// Les valeurs négatives sont ramenées à 0 par sécurité.
  void setPendingCount(int count) {
    final safe = count < 0 ? 0 : count;
    if (safe == state.pendingCount) return;
    state = state.copyWith(pendingCount: safe);
  }

  /// Renseigne la disponibilité réseau détectée (sans jamais bloquer l'UI).
  void setOnline({required bool online}) {
    if (online == state.online) return;
    state = state.copyWith(online: online);
  }

  /// Signale le début d'un cycle de synchronisation (push puis pull).
  void beginSync() {
    if (state.syncing) return;
    state = state.copyWith(syncing: true);
  }

  /// Signale la fin d'un cycle de synchronisation.
  ///
  /// [remainingPending] reflète le nombre d'éléments encore en file après le
  /// cycle (0 si tout a été confirmé). En cas d'échec, les éléments restent en
  /// file et le badge repasse simplement en « N en attente » — jamais d'erreur
  /// bloquante. [needsReviewCount] alimente l'indicateur de revue non bloquant
  /// (conflits résolus côté serveur) ; s'il est omis, la valeur courante est
  /// conservée.
  void endSync({required int remainingPending, int? needsReviewCount}) {
    final safePending = remainingPending < 0 ? 0 : remainingPending;
    final safeReview = needsReviewCount == null
        ? state.needsReviewCount
        : (needsReviewCount < 0 ? 0 : needsReviewCount);
    state = state.copyWith(
      syncing: false,
      pendingCount: safePending,
      needsReviewCount: safeReview,
    );
  }

  /// Met à jour le nombre de conflits nécessitant une revue (non bloquant).
  ///
  /// Les valeurs négatives sont ramenées à 0 par sécurité.
  void setNeedsReview(int count) {
    final safe = count < 0 ? 0 : count;
    if (safe == state.needsReviewCount) return;
    state = state.copyWith(needsReviewCount: safe);
  }

  /// Réinitialise l'indicateur à l'état « à jour, en ligne, rien en attente ».
  void reset() => state = SyncStatusState.initial;
}

/// Provider global de l'indicateur de synchronisation, consommé par le badge
/// d'en-tête et l'écran Menu/Sync.
final syncStatusControllerProvider =
    StateNotifierProvider<SyncStatusController, SyncStatusState>(
  (ref) => SyncStatusController(),
);
