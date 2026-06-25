/**
 * Configuration adaptative de la Coquille_Maps (domaine pur, sans I/O).
 *
 * Ce module **décide** simultanément, à partir du seul Role_Connecte et du
 * nombre de magasins accessibles, les trois éléments adaptatifs de la coquille
 * (Req. 11.1) :
 *  - l'action déclenchée par l'Avatar_Utilisateur (Selecteur_Magasin ou profil) ;
 *  - le contenu de la Liste_Chips (0..10 Chip adaptés au rôle) ;
 *  - la destination du Bouton_Role (route Expo Router + libellé ≤ 20 car. + picto).
 *
 * Il reproduit le motif éprouvé de `deriveDashboard` : **fonction pure**, aucune
 * mutation, triviale à tester (PBT). La table rôle→config est **fermée et
 * exhaustive** sur les 7 rôles RBAC. Aucune région adaptative ne reste vide
 * (configuration par défaut si rôle indéterminé), à l'exception de la
 * Liste_Chips qui peut légitimement être vide pour un rôle sans chip (alors
 * masquée — Req. 4.12 outrepasse 11.3).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 3.1, 3.2, 3.5, 3.8, 4.2-4.8, 8.1-8.8, 8.11, 11.1, 11.2, 11.3, 11.4
 */

import type { Role } from './rbac';
import { isRole } from './rbac';
import { isRolePatron } from './multi-store';

/** Destination de navigation du Bouton_Role (route Expo Router + libellé ≤ 20 car. + picto). */
export interface RoleButtonTarget {
  /** Route Expo Router cible (ex. '/pos', '/stock', '/comptabilite'). */
  readonly route: string;
  /** Libellé FR affiché, ≤ 20 caractères (Req. 8.4, 8.8). */
  readonly labelFr: string;
  /** Identifiant de picto associé à l'écran principal du rôle. */
  readonly icon: string;
  /** `false` ⇒ Bouton_Role désactivé et non actionnable (Req. 8.11). */
  readonly enabled: boolean;
}

/** Action déclenchée par l'Avatar_Utilisateur (Req. 3.1, 3.2, 3.5, 3.8). */
export type AvatarAction =
  | { readonly kind: 'store_selector' }
  | { readonly kind: 'profile'; readonly noticeFr: string | null };

/** Famille métier d'un Chip de la Liste_Chips. */
export type ChipKind =
  | 'category'
  | 'stock_alert'
  | 'transfer'
  | 'time_period'
  | 'expense'
  | 'overdue_credit'
  | 'local_purchase'
  | 'monitoring'
  | 'generic';

/** Descripteur d'un Chip de la Liste_Chips. */
export interface ChipDescriptor {
  readonly id: string;
  readonly labelFr: string;
  readonly kind: ChipKind;
}

/** Indique si le Role_Connecte a pu être déterminé (Req. 11.4). */
export type RoleResolution = 'resolved' | 'indeterminate';

/** Configuration complète de la coquille pour un rôle (sortie unique — Req. 11.1). */
export interface ShellConfig {
  readonly avatarAction: AvatarAction;
  /** 0..10 Chip ; PEUT être vide pour un rôle légitimement sans chip ⇒ Liste_Chips masquée (Req. 4.12, 11.3). */
  readonly chips: readonly ChipDescriptor[];
  readonly roleButton: RoleButtonTarget;
  readonly resolution: RoleResolution;
}

/** Entrée du calcul de configuration de coquille. */
export interface ShellConfigInput {
  /** Rôles de l'utilisateur pour le magasin actif (0..n). Vide/non reconnu ⇒ rôle indéterminé (Req. 11.4). */
  readonly roles: readonly Role[];
  /** Nombre de magasins accessibles à l'utilisateur dans le tenant (Req. 3.1, 3.5, 3.8). */
  readonly accessibleStoreCount: number;
}

/** Nombre maximal de Chip présentés par la Liste_Chips (Req. 4.2-4.8). */
export const MAX_CHIPS = 10;

/** Message FR affiché lorsque l'utilisateur n'a accès à aucun magasin (Req. 3.8). */
export const NO_ACCESSIBLE_STORE_MESSAGE_FR =
  "Aucun magasin ne vous est accessible pour le moment.";

/**
 * Table **fermée** rôle → destination du Bouton_Role (Req. 8.1-8.8, 11). Tous les
 * libellés font au plus 20 caractères et toutes les destinations sont activées.
 */
const ROLE_BUTTON_TABLE: Readonly<Record<Role, RoleButtonTarget>> = {
  owner: {
    route: '/tableau-de-bord',
    labelFr: 'Tableau de bord',
    icon: 'dashboard',
    enabled: true,
  },
  cashier: {
    route: '/pos',
    labelFr: 'Caisse',
    icon: 'point-of-sale',
    enabled: true,
  },
  manager: {
    route: '/caisse-stock',
    labelFr: 'Caisse + Stock',
    icon: 'store',
    enabled: true,
  },
  super_admin: {
    route: '/monitoring',
    labelFr: 'Monitoring',
    icon: 'monitor-heart',
    enabled: true,
  },
  sales_rep: {
    route: '/pos',
    labelFr: 'Vendre',
    icon: 'sell',
    enabled: true,
  },
  stock_keeper: {
    route: '/stock',
    labelFr: 'Stock',
    icon: 'inventory',
    enabled: true,
  },
  accountant: {
    route: '/comptabilite',
    labelFr: 'Comptabilité',
    icon: 'calculate',
    enabled: true,
  },
};

/**
 * Bouton_Role par défaut, **désactivé**, appliqué lorsqu'aucun rôle reconnu
 * n'est déterminé ou qu'un rôle n'a pas d'écran principal défini (Req. 8.11,
 * 11.3, 11.4). L'objet reste non vide (libellé renseigné) afin qu'aucune région
 * ne soit vide, mais `enabled:false` le rend non actionnable.
 */
const DEFAULT_ROLE_BUTTON: RoleButtonTarget = {
  route: '/accueil',
  labelFr: 'Accueil',
  icon: 'home',
  enabled: false,
};

/**
 * Table **fermée** rôle → Chip de la Liste_Chips (Req. 4.2-4.8). Chaque liste
 * contient 0..10 Chip dont le `kind` correspond au métier du rôle. Le Super Admin
 * n'expose **aucun** Chip financier (monitoring uniquement — Req. 4.8).
 */
const CHIPS_TABLE: Readonly<Record<Role, readonly ChipDescriptor[]>> = {
  owner: [
    { id: 'owner-stock-alert', labelFr: 'Alertes stock', kind: 'stock_alert' },
    { id: 'owner-expense', labelFr: 'Dépenses', kind: 'expense' },
    { id: 'owner-overdue-credit', labelFr: 'Crédits en retard', kind: 'overdue_credit' },
  ],
  cashier: [
    { id: 'cashier-jus', labelFr: 'Jus', kind: 'category' },
    { id: 'cashier-habits', labelFr: 'Habits', kind: 'category' },
    { id: 'cashier-boissons', labelFr: 'Boissons', kind: 'category' },
  ],
  manager: [
    { id: 'manager-stock-alert', labelFr: 'Alertes stock', kind: 'stock_alert' },
    { id: 'manager-local-purchase', labelFr: 'Achat local', kind: 'local_purchase' },
  ],
  super_admin: [
    { id: 'admin-monitoring-tenants', labelFr: 'Tenants', kind: 'monitoring' },
    { id: 'admin-monitoring-system', labelFr: 'Système', kind: 'monitoring' },
  ],
  sales_rep: [
    { id: 'sales-cat-textile', labelFr: 'Textile', kind: 'category' },
    { id: 'sales-cat-perles', labelFr: 'Perles', kind: 'category' },
    { id: 'sales-cat-accessoires', labelFr: 'Accessoires', kind: 'category' },
  ],
  stock_keeper: [
    { id: 'stock-alert', labelFr: 'Alertes stock', kind: 'stock_alert' },
    { id: 'stock-transfer', labelFr: 'Transferts', kind: 'transfer' },
  ],
  accountant: [
    { id: 'acct-day', labelFr: "Aujourd'hui", kind: 'time_period' },
    { id: 'acct-week', labelFr: 'Cette semaine', kind: 'time_period' },
    { id: 'acct-month', labelFr: 'Ce mois', kind: 'time_period' },
  ],
};

/**
 * Ordre de **priorité** de sélection du rôle principal lorsqu'un utilisateur
 * cumule plusieurs rôles, afin que la configuration de coquille soit une fonction
 * **déterministe** de l'ensemble de rôles, indépendante de l'ordre du tableau
 * d'entrée. Les rôles de pilotage priment sur les rôles d'exploitation.
 */
const PRIMARY_ROLE_PRIORITY: readonly Role[] = [
  'owner',
  'super_admin',
  'manager',
  'accountant',
  'stock_keeper',
  'cashier',
  'sales_rep',
];

/**
 * Sélectionne le rôle principal d'un ensemble de rôles selon
 * {@link PRIMARY_ROLE_PRIORITY}, en n'acceptant que des rôles reconnus.
 *
 * @returns le rôle de plus haute priorité présent, ou `null` si l'ensemble est
 * vide ou ne contient aucun rôle reconnu (rôle indéterminé — Req. 11.4).
 */
function primaryRole(roles: readonly Role[]): Role | null {
  const recognized = new Set<Role>();
  for (const role of roles) {
    if (isRole(role)) {
      recognized.add(role);
    }
  }
  for (const role of PRIMARY_ROLE_PRIORITY) {
    if (recognized.has(role)) {
      return role;
    }
  }
  return null;
}

/**
 * Décide l'action de l'Avatar_Utilisateur (Req. 3.1, 3.2, 3.5, 3.8).
 *
 * Renvoie `store_selector` **si et seulement si** les rôles confèrent le
 * Role_Patron ({@link isRolePatron}) **et** au moins deux magasins sont
 * accessibles ; renvoie `profile` avec un message non nul lorsque aucun magasin
 * n'est accessible (count ≤ 0) ; renvoie `profile` (sans message) dans tous les
 * autres cas, y compris un seul magasin accessible.
 *
 * Fonction **pure**.
 */
export function resolveAvatarAction(
  roles: readonly Role[],
  accessibleStoreCount: number,
): AvatarAction {
  if (isRolePatron(roles) && accessibleStoreCount >= 2) {
    return { kind: 'store_selector' };
  }
  if (accessibleStoreCount <= 0) {
    return { kind: 'profile', noticeFr: NO_ACCESSIBLE_STORE_MESSAGE_FR };
  }
  return { kind: 'profile', noticeFr: null };
}

/**
 * Chip dédiés au rôle (Req. 4.2-4.8, 4.11, 4.12).
 *
 * @returns la liste **fermée** (0..10) des Chip du rôle ; une **liste vide** pour
 * un rôle `null`/indéterminé (Liste_Chips alors masquée, hauteur = 0). La liste
 * retournée dépend **uniquement** du rôle fourni (aucun résidu d'un rôle
 * précédent — Req. 4.11).
 */
export function chipsForRole(role: Role | null): readonly ChipDescriptor[] {
  if (role === null || !isRole(role)) {
    return [];
  }
  return CHIPS_TABLE[role];
}

/**
 * Destination principale du rôle (Req. 8.1-8.8, 8.11).
 *
 * @returns la destination activée du rôle (libellé ≤ 20 car.), ou le Bouton_Role
 * par défaut **désactivé** pour un rôle `null`/indéterminé ou sans écran
 * principal défini (Req. 8.11).
 */
export function roleButtonTargetForRole(role: Role | null): RoleButtonTarget {
  if (role === null || !isRole(role)) {
    return DEFAULT_ROLE_BUTTON;
  }
  return ROLE_BUTTON_TABLE[role];
}

/**
 * Décide **simultanément** l'action de l'avatar, les Chip et la destination du
 * Bouton_Role pour une entrée donnée (Req. 11.1, 11.2).
 *
 * Fonction **pure** : la sortie ne dépend que de l'entrée (aucun résidu d'un
 * calcul précédent). L'action de l'avatar et la destination du Bouton_Role ne
 * sont jamais vides ; les Chip peuvent être vides pour un rôle légitimement sans
 * chip (Req. 4.12, 11.3). Lorsque le rôle ne peut être déterminé, la
 * configuration par défaut est appliquée et `resolution` vaut `indeterminate`
 * (Req. 11.4).
 */
export function deriveShellConfig(input: ShellConfigInput): ShellConfig {
  const role = primaryRole(input.roles);
  return {
    avatarAction: resolveAvatarAction(input.roles, input.accessibleStoreCount),
    chips: chipsForRole(role),
    roleButton: roleButtonTargetForRole(role),
    resolution: role === null ? 'indeterminate' : 'resolved',
  };
}
