/**
 * Sélection des entrées du Menu_Plus (domaine pur, sans I/O).
 *
 * Le Menu_Plus regroupe les fonctions d'administration, de gestion des employés
 * et d'abonnements (Req. 10.1). Ce module **décide**, à partir du Role_Connecte
 * (RBAC) et du Plan_Abonnement (gating), l'état de chaque entrée :
 *  - **active**     : autorisée par le RBAC et incluse dans le palier courant ;
 *  - **verrouillée**: autorisée par le RBAC mais conditionnée par un palier
 *    supérieur — présentée distinctement avec une invite de mise à niveau
 *    (Req. 10.3) ;
 *  - **masquée**    : non autorisée par le RBAC — **omise** de la sortie (Req. 10.2).
 *
 * Il combine le moteur RBAC (`rbac.ts`), le moteur de gating (`gating.ts`) et
 * suit le motif de `deriveDashboard` (`dashboard.ts`). La sélection d'une entrée
 * verrouillée ne mute **jamais** le palier (fonction pure — Req. 10.5). Si aucune
 * entrée n'est autorisée, un message d'état vide est renvoyé (Req. 10.7).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 10.2, 10.3, 10.5, 10.7
 */

import { isAuthorized, type AppFunction, type Role } from './rbac';
import {
  gateFeature,
  isFeatureAllowed,
  type GatedFeature,
  type Tier,
} from './gating';

/** État d'affichage d'une entrée du Menu_Plus (les entrées masquées sont omises). */
export type ShellMenuEntryState = 'active' | 'locked';

/** Entrée du Menu_Plus telle que présentée (active ou verrouillée). */
export interface ShellMenuEntry {
  /** Identifiant stable de l'entrée. */
  readonly id: string;
  /** Libellé FR affiché. */
  readonly labelFr: string;
  /** Fonction RBAC requise (refus par défaut sinon — entrée masquée). */
  readonly requiredFunction: AppFunction;
  /** `active` ou `locked` (Req. 10.2, 10.3). */
  readonly state: ShellMenuEntryState;
  /** Palier requis lorsque l'entrée est verrouillée, sinon `null` (Req. 10.3). */
  readonly requiredTier: Tier | null;
  /** Invite de mise à niveau FR lorsque verrouillée, sinon `null` (Req. 10.3). */
  readonly upgradeMessageFr: string | null;
}

/** Vue dérivée du Menu_Plus. */
export interface ShellMenuView {
  /** Entrées présentées (actives + verrouillées), entrées masquées omises. */
  readonly entries: readonly ShellMenuEntry[];
  /** Message FR si aucune entrée n'est autorisée pour le rôle, sinon `null` (Req. 10.7). */
  readonly emptyMessageFr: string | null;
}

/** Paramètres de dérivation du Menu_Plus. */
export interface ShellMenuInput {
  /** Rôles RBAC de l'utilisateur pour le magasin actif (cumul possible, 0..n). */
  readonly roles: readonly Role[];
  /** Palier d'abonnement **effectif** du tenant (cf. `effectiveTier`). */
  readonly tier: Tier;
}

/** Message FR d'état vide lorsqu'aucune entrée n'est autorisée (Req. 10.7). */
export const NO_MENU_ENTRIES_MESSAGE_FR =
  "Aucune entrée n'est disponible pour votre rôle.";

/** Définition d'une entrée candidate du Menu_Plus (avant filtrage RBAC/gating). */
interface MenuCatalogItem {
  readonly id: string;
  readonly labelFr: string;
  readonly requiredFunction: AppFunction;
  /** Fonctionnalité gatée associée (verrouillage par palier), le cas échéant. */
  readonly requiredFeature?: GatedFeature;
}

/**
 * Catalogue **fermé et ordonné** des entrées du Menu_Plus (administration,
 * employés, abonnements + fonctions conditionnées par le palier). Une entrée
 * n'est présentée que si le RBAC l'autorise ; son état (active/verrouillée)
 * dépend ensuite du gating de sa `requiredFeature`.
 */
const SHELL_MENU_CATALOG: readonly MenuCatalogItem[] = [
  {
    id: 'platform_admin',
    labelFr: 'Administration plateforme',
    requiredFunction: 'platform_admin',
  },
  {
    id: 'employees',
    labelFr: 'Gestion des employés',
    requiredFunction: 'manage_employees',
  },
  {
    id: 'stores',
    labelFr: 'Magasins',
    requiredFunction: 'manage_stores',
    requiredFeature: 'multi_store',
  },
  {
    id: 'subscription',
    labelFr: 'Abonnement',
    requiredFunction: 'manage_subscription',
  },
  {
    id: 'advanced_reports',
    labelFr: 'Rapports avancés',
    requiredFunction: 'view_financial_dashboard',
    requiredFeature: 'advanced_reports',
  },
];

/**
 * Dérive la vue du Menu_Plus pour un rôle et un palier donnés (Req. 10.2, 10.3,
 * 10.7).
 *
 * Pour chaque entrée du catalogue :
 *  - **masquée** (omise) si le RBAC ne l'autorise pas (Req. 10.2) ;
 *  - **verrouillée** si autorisée mais sa fonctionnalité gatée requiert un palier
 *    supérieur, avec `requiredTier` et l'invite de mise à niveau FR (Req. 10.3) ;
 *  - **active** sinon.
 *
 * Si aucune entrée n'est autorisée, `emptyMessageFr` est renseigné (Req. 10.7).
 *
 * Fonction **pure** : aucune écriture, aucune I/O — n'altère jamais le palier.
 */
export function deriveShellMenu(input: ShellMenuInput): ShellMenuView {
  const entries: ShellMenuEntry[] = [];

  for (const item of SHELL_MENU_CATALOG) {
    if (!isAuthorized(input.roles, item.requiredFunction)) {
      continue; // RBAC : entrée masquée (Req. 10.2).
    }

    if (
      item.requiredFeature !== undefined &&
      !isFeatureAllowed(input.tier, item.requiredFeature)
    ) {
      const decision = gateFeature(input.tier, item.requiredFeature);
      // `gateFeature` renvoie ici nécessairement `allowed:false` (gating non satisfait).
      const requiredTier = decision.allowed ? null : decision.requiredTier;
      const upgradeMessageFr = decision.allowed ? null : decision.message;
      entries.push({
        id: item.id,
        labelFr: item.labelFr,
        requiredFunction: item.requiredFunction,
        state: 'locked',
        requiredTier,
        upgradeMessageFr,
      });
      continue;
    }

    entries.push({
      id: item.id,
      labelFr: item.labelFr,
      requiredFunction: item.requiredFunction,
      state: 'active',
      requiredTier: null,
      upgradeMessageFr: null,
    });
  }

  return {
    entries,
    emptyMessageFr: entries.length === 0 ? NO_MENU_ENTRIES_MESSAGE_FR : null,
  };
}

/** Résultat pur d'une sélection d'entrée du Menu_Plus. */
export interface ShellMenuSelection {
  /** Palier **inchangé** : la sélection ne mute jamais l'abonnement (Req. 10.5). */
  readonly tier: Tier;
  /** Invite de mise à niveau FR si l'entrée est verrouillée, sinon `null`. */
  readonly upgradePromptFr: string | null;
  /** `true` si l'accès à la fonction est autorisé (entrée active). */
  readonly accessGranted: boolean;
}

/**
 * Décide l'effet de la **sélection** d'une entrée du Menu_Plus (Req. 10.5).
 *
 * Une entrée **verrouillée** empêche l'accès et présente l'invite de mise à
 * niveau, **sans jamais modifier le palier** (`tier` renvoyé inchangé). Une
 * entrée **active** accorde l'accès.
 *
 * Fonction **pure**.
 */
export function selectShellMenuEntry(
  entry: ShellMenuEntry,
  tier: Tier,
): ShellMenuSelection {
  if (entry.state === 'locked') {
    return {
      tier, // jamais muté (Req. 10.5).
      upgradePromptFr: entry.upgradeMessageFr,
      accessGranted: false,
    };
  }
  return { tier, upgradePromptFr: null, accessGranted: true };
}
