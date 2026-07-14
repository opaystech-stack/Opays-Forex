/**
 * Règles de résolution de conflit de synchronisation (domaine pur, sans I/O).
 *
 * Lorsqu'une même donnée est modifiée concurremment en local et côté serveur,
 * le moteur de synchronisation (couche Data) délègue la décision à ces règles
 * métier pures. Elles n'effectuent aucune écriture : elles décrivent la
 * résolution (enregistrements à conserver, alerte éventuelle au responsable),
 * que la couche Data applique ensuite à la réconciliation.
 *
 * Stratégies par type de donnée (design.md § Moteur de synchronisation) :
 *
 * | Type de donnée        | Stratégie                                  |
 * |-----------------------|--------------------------------------------|
 * | Ventes (`sale`)       | Conserver les deux enregistrements         |
 * | Stock (`stock_movement`) | Dernier-écrit-gagne + alerte responsable |
 * | Crédits (`credit`)    | Conserver les deux + alerte responsable    |
 * | Fiches produit (`product`) | Merge des champs modifiés             |
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 4.6, 4.7, 4.8
 */

/**
 * Entité versionnée minimale (design.md § Data Models : `Versioned`).
 *
 * `updatedAt` (epoch ms) et `version` permettent d'ordonner deux variantes
 * concurrentes d'une même donnée.
 */
export interface Versioned {
  readonly updatedAt: number;
  readonly version: number;
}

/**
 * Types de données concernés par la résolution de conflit.
 *
 * Superset des `SyncEntityKind` de la couche Data, augmenté de `product`
 * (les fiches produit sont réconciliées par merge — design.md). Garder ce type
 * défini dans le domaine évite toute dépendance Domain → Data (architecture
 * propre) ; tout `SyncEntityKind` reste assignable à `ConflictKind`.
 */
export type ConflictKind =
  | 'sale'
  | 'stock_movement'
  | 'supply'
  | 'expense'
  | 'customer'
  | 'credit'
  | 'report'
  | 'product';

/**
 * Stratégie de résolution appliquée à un conflit.
 *
 * - `keep_both`       : les deux variantes sont conservées (aucun écrasement).
 * - `last_write_wins` : seule la variante la plus récente est conservée.
 * - `merge_fields`    : les champs des deux variantes sont fusionnés.
 */
export type ConflictStrategy = 'keep_both' | 'last_write_wins' | 'merge_fields';

/**
 * Motif d'alerte adressée au responsable lors de la résolution.
 *
 * - `credit_conflict` : crédits clients concurrents conservés (Req. 4.7).
 * - `stock_conflict`  : ajustements de stock concurrents, dernier-écrit-gagne (Req. 4.8).
 */
export type ResponsableAlertReason = 'credit_conflict' | 'stock_conflict';

/**
 * Alerte métier à présenter au responsable. Purement descriptive : son
 * acheminement (notification, indicateur) relève de la couche présentation.
 */
export interface ResponsableAlert {
  readonly reason: ResponsableAlertReason;
  readonly kind: ConflictKind;
}

/**
 * Résultat d'une résolution de conflit.
 *
 * - `resolved` : enregistrements à conserver après résolution
 *   (2 pour `keep_both`, 1 pour `last_write_wins` / `merge_fields`).
 * - `alert`    : alerte au responsable, présente ssi la règle l'exige
 *   (crédits, stock), `null` sinon.
 */
export interface ConflictResolution<T extends Versioned = Versioned> {
  readonly kind: ConflictKind;
  readonly strategy: ConflictStrategy;
  readonly resolved: readonly T[];
  readonly alert: ResponsableAlert | null;
}

/**
 * Compare deux entités versionnées pour déterminer la plus récente.
 *
 * Ordre : `updatedAt` décroissant en priorité ; en cas d'égalité, `version`
 * décroissante ; en cas d'égalité parfaite, le distant (`remote`) prime, le
 * backend faisant autorité (design.md § Gating / réconciliation).
 *
 * @returns une valeur > 0 si `remote` l'emporte, < 0 si `local` l'emporte.
 */
function remoteWins(local: Versioned, remote: Versioned): boolean {
  if (remote.updatedAt !== local.updatedAt) {
    return remote.updatedAt > local.updatedAt;
  }
  if (remote.version !== local.version) {
    return remote.version > local.version;
  }
  // Égalité parfaite : le backend fait autorité.
  return true;
}

/**
 * Sélectionne la variante la plus récente (règle dernier-écrit-gagne).
 */
function latest<T extends Versioned>(local: T, remote: T): T {
  return remoteWins(local, remote) ? remote : local;
}

/**
 * Fusionne les champs de deux variantes concurrentes d'une fiche produit
 * (« merge des champs modifiés »).
 *
 * Faute de version de base permettant un merge à trois voies, la fusion est
 * déterministe : l'union des champs des deux variantes est conservée et, pour
 * tout champ présent des deux côtés, la valeur de la variante **la plus
 * récente** l'emporte. Les métadonnées de version résultantes prennent le
 * maximum des deux (`updatedAt`, `version`), de sorte que la fiche fusionnée
 * domine ses deux ancêtres.
 */
export function mergeVersionedFields<T extends Versioned>(local: T, remote: T): T {
  const newer = remoteWins(local, remote) ? remote : local;
  const older = newer === remote ? local : remote;

  // Union des champs : l'ancien fournit les champs absents du récent, le récent
  // l'emporte sur les champs communs.
  const merged = { ...older, ...newer } as T;

  return {
    ...merged,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    version: Math.max(local.version, remote.version),
  };
}

/**
 * Résout un conflit de synchronisation entre une variante locale et une
 * variante distante d'une même donnée, selon les règles métier par type.
 *
 * Aucune écriture n'est effectuée : la fonction est pure et renvoie la
 * description de la résolution à appliquer.
 *
 * - `sale`           : conserver les deux ventes distinctes (Req. 4.6).
 * - `credit`         : conserver les deux crédits + alerte responsable (Req. 4.7).
 * - `stock_movement` : dernier-écrit-gagne + alerte responsable (Req. 4.8).
 * - `product`        : merge des champs modifiés.
 * - autres types     : dernier-écrit-gagne par défaut (non spécifié par la
 *   charte de conflits ; choix déterministe évitant la perte de donnée du
 *   côté le plus récent).
 *
 * @param kind   Type de donnée en conflit.
 * @param local  Variante locale (téléphone, source de vérité primaire).
 * @param remote Variante distante (téléchargée du backend).
 */
export function resolveConflict<T extends Versioned>(
  kind: ConflictKind,
  local: T,
  remote: T,
): ConflictResolution<T> {
  switch (kind) {
    // Ventes : deux ventes simultanées = deux ventes (aucun écrasement).
    case 'sale':
      return {
        kind,
        strategy: 'keep_both',
        resolved: [local, remote],
        alert: null,
      };

    // Crédits clients : conserver les deux + alerter le responsable.
    case 'credit':
      return {
        kind,
        strategy: 'keep_both',
        resolved: [local, remote],
        alert: { reason: 'credit_conflict', kind },
      };

    // Ajustements de stock : dernier-écrit-gagne + alerter le responsable.
    case 'stock_movement':
      return {
        kind,
        strategy: 'last_write_wins',
        resolved: [latest(local, remote)],
        alert: { reason: 'stock_conflict', kind },
      };

    // Fiches produit : merge des champs modifiés.
    case 'product':
      return {
        kind,
        strategy: 'merge_fields',
        resolved: [mergeVersionedFields(local, remote)],
        alert: null,
      };

    // Types non couverts par la charte de conflits : dernier-écrit-gagne, sans
    // alerte. Choix déterministe et conservateur (la donnée la plus récente est
    // retenue) en l'absence de règle métier dédiée.
    case 'supply':
    case 'expense':
    case 'customer':
    case 'report':
    default:
      return {
        kind,
        strategy: 'last_write_wins',
        resolved: [latest(local, remote)],
        alert: null,
      };
  }
}
