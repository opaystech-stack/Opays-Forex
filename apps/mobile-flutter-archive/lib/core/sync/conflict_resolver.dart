import 'sync_models.dart';

/// Stratégie de résolution d'un conflit de synchronisation (règles métier
/// OpaysBiz, steering offline-first).
///
/// | Type de donnée        | Stratégie                     |
/// |-----------------------|-------------------------------|
/// | Ventes                | Conserver les deux            |
/// | Stock (ajustement)    | Last-write-wins + alerte      |
/// | Fiches produit/client | Merge des champs modifiés     |
/// | Crédits / paiements   | Conserver les deux + alerte   |
enum ConflictStrategy {
  /// Conserver les deux enregistrements (deux ventes simultanées = deux ventes ;
  /// deux crédits = deux crédits). Aucune donnée n'est écrasée.
  keepBoth,

  /// La dernière écriture l'emporte (ajustements de stock). Le perdant est
  /// signalé pour revue.
  lastWriteWins,

  /// Fusion des seuls champs modifiés (fiches produit/client).
  mergeFields,
}

/// Issue de la résolution d'un conflit pour une entité synchronisée.
///
/// La résolution effective des données est opérée côté Backend ; côté mobile,
/// cette structure décrit la stratégie applicable, indique si le responsable
/// doit être alerté ([alert]) et si l'élément doit alimenter l'indicateur de
/// revue non bloquant ([needsReview]).
class ConflictResolution {
  const ConflictResolution({
    required this.entity,
    required this.id,
    required this.strategy,
    required this.alert,
    required this.needsReview,
    this.conflictedFields = const [],
  });

  /// Entité concernée par le conflit.
  final SyncEntity entity;

  /// Identifiant stable (clé de sync) de l'enregistrement en conflit.
  final String id;

  /// Stratégie de résolution métier appliquée.
  final ConflictStrategy strategy;

  /// `true` si le conflit doit déclencher une alerte au responsable
  /// (ajustements de stock, crédits — steering offline-first).
  final bool alert;

  /// `true` si l'élément doit être porté à l'indicateur de revue non bloquant
  /// (`needsReview` serveur OU stratégie nécessitant une alerte).
  final bool needsReview;

  /// Champs en conflit signalés par le Backend (utile pour le merge / la revue).
  final List<String> conflictedFields;
}

/// Description immuable d'une stratégie : couple (stratégie, alerte responsable).
typedef ConflictStrategySpec = ({ConflictStrategy strategy, bool alert});

/// ConflictResolver — applique les règles métier de résolution de conflits.
///
/// Le résolveur est une fonction **totale et pure** : pour toute entité connue,
/// il fournit une stratégie déterministe (conserver les deux / last-write-wins /
/// merge) et indique si une alerte au responsable est requise, conformément au
/// steering offline-first. Il ne touche ni la base ni le réseau.
class ConflictResolver {
  const ConflictResolver._();

  /// Statut serveur signalant un conflit nécessitant résolution.
  static const String conflictStatus = 'conflict';

  /// Retourne la stratégie métier (et le besoin d'alerte) pour une [entity].
  static ConflictStrategySpec strategyFor(SyncEntity entity) {
    switch (entity) {
      case SyncEntity.sale:
        // Deux ventes simultanées = deux ventes ; aucune alerte.
        return (strategy: ConflictStrategy.keepBoth, alert: false);
      case SyncEntity.expense:
        // Une Depense est une charge immuable, jamais éditée : deux dépenses
        // simultanées = deux dépenses (conserver les deux, aucune alerte),
        // à l'image d'une vente.
        return (strategy: ConflictStrategy.keepBoth, alert: false);
      case SyncEntity.credit:
      case SyncEntity.creditPayment:
        // Conserver les deux + alerte au responsable.
        return (strategy: ConflictStrategy.keepBoth, alert: true);
      case SyncEntity.stockMovement:
        // Ajustement de stock : last-write-wins + alerte au responsable.
        return (strategy: ConflictStrategy.lastWriteWins, alert: true);
      case SyncEntity.product:
      case SyncEntity.customer:
      case SyncEntity.commerceProfile:
        // Fiches : merge des champs modifiés ; pas d'alerte bloquante.
        return (strategy: ConflictStrategy.mergeFields, alert: false);
    }
  }

  /// Résout l'ensemble des [results] d'un push : ne retient que les conflits
  /// (`status == conflict`) et leur applique la stratégie métier.
  ///
  /// Les résultats `applied` / `skipped` ne produisent aucune résolution (ils
  /// sont confirmés et purgés de la File_Sync). Les entités inconnues sont
  /// ignorées (robustesse : ne jamais faire échouer le cycle de sync).
  static List<ConflictResolution> resolve(List<SyncChangeResult> results) {
    final resolutions = <ConflictResolution>[];
    for (final result in results) {
      if (result.status != conflictStatus) continue;
      final entity = _entityOrNull(result.entity);
      if (entity == null) continue;
      final spec = strategyFor(entity);
      resolutions.add(
        ConflictResolution(
          entity: entity,
          id: result.id,
          strategy: spec.strategy,
          alert: spec.alert,
          // Revue requise si le Backend la demande OU si la stratégie alerte.
          needsReview: result.needsReview || spec.alert,
          conflictedFields: result.conflictedFields,
        ),
      );
    }
    return resolutions;
  }

  /// Convertit une représentation « wire » en [SyncEntity], `null` si inconnue.
  static SyncEntity? _entityOrNull(String wire) {
    for (final entity in SyncEntity.values) {
      if (syncEntityWire(entity) == wire) return entity;
    }
    return null;
  }
}
