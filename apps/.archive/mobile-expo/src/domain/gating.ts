/**
 * Moteur de gating d'abonnement (domaine pur, sans I/O).
 *
 * Le Gating_Abonnement restreint les fonctionnalités et le nombre de magasins
 * selon le palier d'abonnement { Free, Pro, Enterprise }. Toute la logique est
 * **pure** (aucune I/O, aucune dépendance native) : elle est donc évaluable
 * hors ligne, instantanément, à partir de l'état d'abonnement persisté
 * localement (cf. Req. 9.4, < 500 ms — trivialement satisfait par une fonction
 * pure). Le rendu de l'invite de mise à niveau et la persistance de l'état
 * relèvent des couches présentation / data ; ce module se contente de **décider**.
 *
 * Décisions de blocage : l'état applicatif n'est **jamais** muté ici. Une
 * décision de blocage renvoie un objet immuable décrivant le palier requis et
 * un message en français, que la présentation affiche (Req. 9.2, 9.3).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6
 */

/**
 * Palier d'abonnement OpaysBiz.
 */
export type Tier = 'free' | 'pro' | 'enterprise';

/**
 * Ordre total des paliers (du moins au plus permissif). Sert à comparer les
 * paliers et à déterminer le palier minimal requis pour une fonctionnalité.
 */
const TIER_RANK: Readonly<Record<Tier, number>> = {
  free: 0,
  pro: 1,
  enterprise: 2,
};

/**
 * Paliers ordonnés du moins au plus permissif (dérivé de {@link TIER_RANK}).
 */
const TIERS_ASCENDING: readonly Tier[] = (
  Object.keys(TIER_RANK) as Tier[]
).sort((a, b) => TIER_RANK[a] - TIER_RANK[b]);

/**
 * Libellés français des paliers, utilisés dans les invites de mise à niveau.
 */
const TIER_LABELS: Readonly<Record<Tier, string>> = {
  free: 'Free',
  pro: 'Pro',
  enterprise: 'Enterprise',
};

/**
 * Limite de magasins par palier (Req. 9.1) :
 *  - Free       : 1 magasin ;
 *  - Pro        : au plus 5 magasins ;
 *  - Enterprise : illimité (`Infinity`).
 */
export function maxStores(tier: Tier): number {
  switch (tier) {
    case 'free':
      return 1;
    case 'pro':
      return 5;
    case 'enterprise':
      return Infinity;
  }
}

/**
 * Indique si un magasin supplémentaire peut être ajouté.
 *
 * @returns `true` **si et seulement si** le nombre courant de magasins est
 * strictement inférieur à la limite du palier (Property 22 / Req. 7.5, 9.1, 9.3).
 *
 * Un `currentCount` négatif ou non entier est traité de façon conservatrice :
 * seul un entier ≥ 0 strictement inférieur à la limite autorise l'ajout.
 */
export function canAddStore(tier: Tier, currentCount: number): boolean {
  if (!Number.isInteger(currentCount) || currentCount < 0) {
    return false;
  }
  return currentCount < maxStores(tier);
}

/**
 * État d'abonnement persisté localement (source d'évaluation hors ligne).
 *
 * - `tier`      : palier courant connu localement ;
 * - `updatedAt` : horodatage (epoch ms) de la dernière mise à jour locale ;
 * - `expiresAt` : horodatage d'expiration (epoch ms), ou `null` si sans
 *   expiration.
 */
export interface SubscriptionState {
  readonly tier: Tier;
  readonly updatedAt: number;
  readonly expiresAt: number | null;
}

/**
 * Palier effectif évalué à partir de l'état local (Req. 9.5).
 *
 * Renvoie `'free'` par défaut si l'état est absent (`null`/`undefined`) ou
 * expiré (`expiresAt` non nul et ≤ `now`). Sinon renvoie le palier de l'état.
 *
 * @param state état d'abonnement local, ou `null`/`undefined` si absent.
 * @param now   instant de référence (epoch ms), injecté pour la testabilité.
 */
export function effectiveTier(
  state: SubscriptionState | null | undefined,
  now: number,
): Tier {
  if (!state) {
    return 'free';
  }
  if (state.expiresAt !== null && state.expiresAt <= now) {
    return 'free';
  }
  return state.tier;
}

/**
 * Réconcilie l'état local avec l'état backend faisant autorité (Req. 9.6).
 *
 * Le backend fait autorité : lorsqu'une mise à jour d'abonnement est reçue,
 * l'état backend remplace l'état local. La fonction est pure et renvoie le
 * nouvel état à persister (la persistance relève de la couche data).
 *
 * @param _local  état local courant (conservé pour la symétrie de l'API ;
 *                le backend prévaut systématiquement).
 * @param backend état faisant autorité reçu du backend.
 */
export function reconcileSubscription(
  _local: SubscriptionState | null | undefined,
  backend: SubscriptionState,
): SubscriptionState {
  return backend;
}

/**
 * Fonctionnalités soumises au gating par palier.
 *
 * Catalogue **par défaut** de la politique commerciale OpaysBiz (palier minimal
 * requis par fonctionnalité). Le moteur reste data-driven : un catalogue
 * alternatif peut être injecté dans {@link gateFeature} / {@link isFeatureAllowed}.
 */
export type GatedFeature =
  | 'multi_store'
  | 'whatsapp_notifications'
  | 'advanced_reports'
  | 'ai_assistant'
  | 'unlimited_stores'
  | 'priority_support';

/**
 * Palier minimal requis pour chaque fonctionnalité gatée (catalogue par défaut).
 *
 * Les fonctionnalités cœur du MVP (POS, stock, dépenses, clients, crédits,
 * factures, OCR, vocal) ne figurent pas ici : elles sont disponibles dès le
 * palier Free et ne sont donc jamais bloquées par le gating.
 */
export const DEFAULT_FEATURE_REQUIREMENTS: Readonly<
  Record<GatedFeature, Tier>
> = {
  multi_store: 'pro',
  whatsapp_notifications: 'pro',
  advanced_reports: 'pro',
  ai_assistant: 'pro',
  unlimited_stores: 'enterprise',
  priority_support: 'enterprise',
};

/**
 * Décision de gating, immuable : soit l'accès est autorisé, soit il est bloqué
 * avec le palier requis et un message d'invite de mise à niveau en français.
 *
 * En cas de blocage, aucun état n'est muté (Req. 9.2, 9.3) : la présentation se
 * contente d'afficher `message`.
 */
export type GatingDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly requiredTier: Tier;
      readonly message: string;
    };

/** Compare deux paliers : `true` si `tier` est au moins aussi permissif que `required`. */
function tierSatisfies(tier: Tier, required: Tier): boolean {
  return TIER_RANK[tier] >= TIER_RANK[required];
}

/**
 * Indique si une fonctionnalité est incluse dans le palier courant.
 *
 * @returns `true` **si et seulement si** le palier courant est au moins égal au
 * palier minimal requis par la fonctionnalité (Property 23 / Req. 9.2).
 */
export function isFeatureAllowed(
  tier: Tier,
  feature: GatedFeature,
  requirements: Readonly<
    Record<GatedFeature, Tier>
  > = DEFAULT_FEATURE_REQUIREMENTS,
): boolean {
  return tierSatisfies(tier, requirements[feature]);
}

/**
 * Construit le message d'invite de mise à niveau en français, nommant le palier
 * requis (Req. 9.2).
 */
function upgradeMessage(requiredTier: Tier): string {
  return (
    `Cette fonctionnalité nécessite le palier ${TIER_LABELS[requiredTier]}. ` +
    `Mettez à niveau votre abonnement pour y accéder.`
  );
}

/**
 * Décide de l'accès à une fonctionnalité pour un palier donné (Req. 9.2).
 *
 * - Autorisé : renvoie `{ allowed: true }`.
 * - Bloqué : renvoie `{ allowed: false, requiredTier, message }` sans muter
 *   aucun état ; `message` est l'invite de mise à niveau en français nommant le
 *   palier requis.
 */
export function gateFeature(
  tier: Tier,
  feature: GatedFeature,
  requirements: Readonly<
    Record<GatedFeature, Tier>
  > = DEFAULT_FEATURE_REQUIREMENTS,
): GatingDecision {
  if (isFeatureAllowed(tier, feature, requirements)) {
    return { allowed: true };
  }
  const requiredTier = requirements[feature];
  return { allowed: false, requiredTier, message: upgradeMessage(requiredTier) };
}

/**
 * Détermine le palier minimal autorisant strictement plus de `currentCount`
 * magasins, ou `null` si aucun palier ne le permet (cas théorique : Enterprise
 * est illimité, donc un palier existe toujours pour un `currentCount` fini).
 */
function tierAllowingMoreStores(currentCount: number): Tier | null {
  for (const tier of TIERS_ASCENDING) {
    if (currentCount < maxStores(tier)) {
      return tier;
    }
  }
  return null;
}

/**
 * Décide de l'ajout d'un magasin pour un palier et un nombre courant donnés
 * (Req. 7.5, 9.3).
 *
 * - Autorisé : renvoie `{ allowed: true }`.
 * - Bloqué : renvoie `{ allowed: false, requiredTier, message }` (liste de
 *   magasins conservée inchangée), `message` étant l'invite de mise à niveau en
 *   français. `requiredTier` est le palier minimal permettant l'ajout.
 */
export function gateAddStore(tier: Tier, currentCount: number): GatingDecision {
  if (canAddStore(tier, currentCount)) {
    return { allowed: true };
  }
  // Palier minimal qui autoriserait un magasin supplémentaire (toujours défini
  // pour un nombre fini de magasins, Enterprise étant illimité).
  const requiredTier = tierAllowingMoreStores(currentCount) ?? 'enterprise';
  const message =
    `Limite de magasins atteinte pour le palier ${TIER_LABELS[tier]}. ` +
    `Passez au palier ${TIER_LABELS[requiredTier]} pour ajouter un magasin.`;
  return { allowed: false, requiredTier, message };
}
