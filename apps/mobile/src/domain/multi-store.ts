/**
 * Multi-magasins — décision pure d'ajout de magasin (domaine, sans I/O).
 *
 * Le Role_Patron (Propriétaire + Super Admin — cf. glossaire) est le seul
 * habilité à ajouter un magasin (Req. 7.5, 8.6). L'ajout n'est autorisé que si
 * le Gating_Abonnement laisse de la place au regard du nombre de magasins déjà
 * actifs (Req. 7.5, 9.3). Dans le cas contraire, la création est refusée,
 * **l'état est conservé inchangé** (aucune mutation ici, c'est une décision
 * pure), et un message en français indique la cause (limite atteinte ou rôle
 * insuffisant) — Req. 7.6.
 *
 * Ce module ne fait que **décider** : il combine la garde de rôle (Role_Patron)
 * et le moteur de gating ({@link gateAddStore}). La présentation affiche le
 * message ; la couche data n'écrit le nouveau magasin que si la décision est
 * `allowed` (cf. `data/active-store.ts`). Étant pur, il est évaluable hors ligne
 * et instantanément, depuis l'état d'abonnement et les rôles persistés localement.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 7.5, 7.6
 */

import { gateAddStore, type Tier } from './gating';
import { isRole, type Role } from './rbac';

/**
 * Rôles composant le **Role_Patron** (glossaire) : Propriétaire (`owner`) et
 * Super Admin (`super_admin`). Seuls ces rôles peuvent ajouter un magasin.
 */
export const ROLE_PATRON_ROLES: readonly Role[] = ['owner', 'super_admin'];

const ROLE_PATRON_SET: ReadonlySet<Role> = new Set<Role>(ROLE_PATRON_ROLES);

/**
 * Indique si l'ensemble de rôles (du magasin actif) confère le Role_Patron.
 *
 * @returns `true` **si et seulement si** au moins un rôle reconnu de `roles`
 * appartient à {@link ROLE_PATRON_ROLES} ; tout rôle non reconnu est ignoré
 * (refus par défaut, cohérent avec le moteur RBAC).
 */
export function isRolePatron(roles: readonly Role[]): boolean {
  for (const role of roles) {
    if (isRole(role) && ROLE_PATRON_SET.has(role)) {
      return true;
    }
  }
  return false;
}

/** Raison d'un refus d'ajout de magasin. */
export type AddStoreDenialReason = 'not_patron' | 'subscription_limit';

/**
 * Décision d'ajout de magasin, immuable. Aucun état n'est muté lors d'un refus
 * (Req. 7.6) : la présentation se contente d'afficher `message`, et la couche
 * data ne persiste le magasin que si `allowed` est vrai.
 */
export type AddStoreDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason: 'not_patron';
      readonly message: string;
    }
  | {
      readonly allowed: false;
      readonly reason: 'subscription_limit';
      readonly requiredTier: Tier;
      readonly message: string;
    };

/** Message FR affiché lorsque l'utilisateur n'a pas le Role_Patron (Req. 7.5). */
export const NOT_PATRON_MESSAGE =
  "Seul le Propriétaire peut ajouter un magasin.";

/** Paramètres de la décision d'ajout de magasin. */
export interface AddStoreInput {
  /** Rôles de l'utilisateur pour le magasin actif (cumul possible). */
  readonly roles: readonly Role[];
  /** Palier d'abonnement effectif (cf. `effectiveTier`). */
  readonly tier: Tier;
  /** Nombre de magasins déjà actifs pour le tenant. */
  readonly currentStoreCount: number;
}

/**
 * Décide si un magasin peut être ajouté (Req. 7.5, 7.6).
 *
 * Ordre d'évaluation :
 *  1. **Garde de rôle** : si l'utilisateur n'a pas le Role_Patron, refus
 *     (`reason: 'not_patron'`) — aucun magasin n'est créé.
 *  2. **Gating d'abonnement** : sinon, délègue à {@link gateAddStore}. Si la
 *     limite du palier est atteinte, refus (`reason: 'subscription_limit'`) avec
 *     le palier requis et l'invite de mise à niveau ; l'état reste inchangé.
 *  3. Sinon, l'ajout est autorisé (`allowed: true`).
 *
 * Fonction **pure** : aucune écriture, aucune I/O.
 */
export function decideAddStore(input: AddStoreInput): AddStoreDecision {
  if (!isRolePatron(input.roles)) {
    return { allowed: false, reason: 'not_patron', message: NOT_PATRON_MESSAGE };
  }

  const gate = gateAddStore(input.tier, input.currentStoreCount);
  if (gate.allowed) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'subscription_limit',
    requiredTier: gate.requiredTier,
    message: gate.message,
  };
}
