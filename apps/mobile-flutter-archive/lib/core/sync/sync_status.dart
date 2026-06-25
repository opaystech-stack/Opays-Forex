/// État de l'indicateur de synchronisation offline-first (R17.3).
///
/// Cet état est **purement informatif et non bloquant** : il décrit où en est la
/// File_Sync sans jamais empêcher un parcours métier. L'utilisateur ne doit
/// JAMAIS voir « connexion requise » ; le badge se contente de refléter le
/// nombre d'éléments en attente et l'activité de synchronisation.
library;

/// Catégorie visuelle du statut de synchronisation, dérivée des faits bruts
/// (`online`, `syncing`, `pendingCount`).
enum SyncStatusKind {
  /// Tout est synchronisé : point vert « À jour ».
  upToDate,

  /// Des modifications locales restent dans la File_Sync : point orange « N en attente ».
  pending,

  /// Une synchronisation est en cours : point bleu « Synchronisation… ».
  syncing,

  /// Aucun réseau et aucune modification en attente : point gris « Hors ligne ».
  offline,
}

/// Instantané immuable du statut de synchronisation.
///
/// Conserve les faits bruts ([online], [syncing], [pendingCount]) et en dérive
/// la catégorie ([kind]) ainsi que le libellé français ([label]). Aucune logique
/// réseau n'est portée ici : c'est un simple objet de valeur consommé par l'UI.
class SyncStatusState {
  const SyncStatusState({
    this.online = true,
    this.syncing = false,
    this.pendingCount = 0,
    this.needsReviewCount = 0,
  })  : assert(pendingCount >= 0, 'pendingCount ne peut pas être négatif'),
        assert(
          needsReviewCount >= 0,
          'needsReviewCount ne peut pas être négatif',
        );

  /// État initial par défaut : en ligne, rien en attente, à jour.
  static const SyncStatusState initial = SyncStatusState();

  /// Présence d'une connexion réseau exploitable.
  final bool online;

  /// Une synchronisation (push/pull) est en cours.
  final bool syncing;

  /// Nombre de modifications locales en attente dans la File_Sync.
  final int pendingCount;

  /// Nombre de conflits de synchronisation nécessitant une revue (R17.5).
  ///
  /// Purement informatif et **non bloquant** : il signale que des conflits ont
  /// été résolus côté serveur (ajustements de stock, crédits) et méritent
  /// l'attention du responsable, sans jamais empêcher un parcours métier.
  final int needsReviewCount;

  /// `true` si au moins un conflit attend une revue non bloquante.
  bool get hasReviews => needsReviewCount > 0;

  /// Libellé français court de l'indicateur de revue, `null` si aucun conflit.
  String? get reviewLabel =>
      hasReviews ? '$needsReviewCount à vérifier' : null;

  /// Catégorie visuelle dérivée, dans l'ordre de priorité d'affichage.
  ///
  /// Priorité : synchronisation en cours > éléments en attente > hors ligne >
  /// à jour. Les éléments en attente priment sur l'état hors ligne car le badge
  /// d'en-tête doit toujours montrer le travail restant à pousser.
  SyncStatusKind get kind {
    if (syncing) return SyncStatusKind.syncing;
    if (pendingCount > 0) return SyncStatusKind.pending;
    if (!online) return SyncStatusKind.offline;
    return SyncStatusKind.upToDate;
  }

  /// Libellé français court affiché à côté de la pastille de couleur.
  String get label {
    switch (kind) {
      case SyncStatusKind.syncing:
        return 'Synchronisation…';
      case SyncStatusKind.pending:
        return '$pendingCount en attente';
      case SyncStatusKind.offline:
        return 'Hors ligne';
      case SyncStatusKind.upToDate:
        return 'À jour';
    }
  }

  SyncStatusState copyWith({
    bool? online,
    bool? syncing,
    int? pendingCount,
    int? needsReviewCount,
  }) {
    return SyncStatusState(
      online: online ?? this.online,
      syncing: syncing ?? this.syncing,
      pendingCount: pendingCount ?? this.pendingCount,
      needsReviewCount: needsReviewCount ?? this.needsReviewCount,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SyncStatusState &&
          runtimeType == other.runtimeType &&
          online == other.online &&
          syncing == other.syncing &&
          pendingCount == other.pendingCount &&
          needsReviewCount == other.needsReviewCount;

  @override
  int get hashCode =>
      Object.hash(online, syncing, pendingCount, needsReviewCount);

  @override
  String toString() =>
      'SyncStatusState(online: $online, syncing: $syncing, '
      'pendingCount: $pendingCount, needsReviewCount: $needsReviewCount)';
}
