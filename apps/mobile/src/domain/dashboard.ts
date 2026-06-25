/**
 * Tableau_Bord_Adaptatif & Menu_Plus — dérivation pure des actions (domaine, sans I/O).
 *
 * L'écran d'accueil présente un jeu d'**actions** qui dépend **du/des rôle(s)** de l'utilisateur
 * pour le **magasin actif** (Req. 19). Ce module est volontairement **pur** (aucune I/O, aucune
 * dépendance native) : il **décide** ce qui doit être affiché à partir des rôles RBAC persistés
 * localement, du palier d'abonnement effectif et du nombre de magasins. Le rendu (grille
 * d'actions, Menu_Plus, message FR) relève de la présentation (`AdaptiveDashboard.tsx`).
 *
 * Règles métier (Req. 19) :
 *  - 19.1 : Role_Vendeur ⇒ EXACTEMENT { POS, dépense du jour, stock local, micro IA }, **sans**
 *    graphique financier global (CA / profit / marge consolidés).
 *  - 19.2 : Role_Magasinier ⇒ stock OCR (photo/PDF), mouvements, transferts.
 *  - 19.3 : Role_Comptable ⇒ rapports de marge, validation des dépenses, crédits, RAG.
 *  - 19.4 : Role_Patron ⇒ gestion multi-magasins, ajout de magasin (soumis au Gating_Abonnement),
 *    profit net consolidé (= Ventes − Dépenses).
 *  - 19.5/19.6 : les fonctions secondaires vont au Menu_Plus, qui **respecte le RBAC et le
 *    Gating_Abonnement** pour chaque fonction présentée.
 *  - 19.7 : aucun rôle reconnu pour le magasin actif ⇒ **aucune action** + message FR.
 *  - 19.8 : en cas de **cumul** de rôles, l'union **dédupliquée** des actions est présentée ; la
 *    suppression du graphique financier propre au Role_Vendeur reste appliquée (le Role_Vendeur
 *    ne **contribue** jamais de graphique financier, même au sein d'un cumul).
 *  - 19.9 : ajout de magasin bloqué par le gating ⇒ refus, état inchangé, message « limite
 *    atteinte » (délégué à {@link decideAddStore} / `multi-store.ts`).
 *
 * Cohérence RBAC : chaque action primaire déclare la {@link AppFunction} qu'elle requiert ; elle
 * n'est présentée que si les rôles l'autorisent ({@link isAuthorized}) — refus par défaut sinon.
 * Le Menu_Plus est dérivé des fonctions **autorisées** non déjà couvertes par une action primaire,
 * puis filtré par le Gating_Abonnement.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 19.9
 */

import { isAuthorized, isRole, type AppFunction, type Role } from './rbac';
import { isFeatureAllowed, type GatedFeature, type Tier } from './gating';
import { decideAddStore, type AddStoreDecision } from './multi-store';

/**
 * Identifiants stables des actions du Tableau_Bord_Adaptatif (libellés métier de la Req. 19).
 */
export type DashboardActionId =
  | 'pos' // POS tactile/vocal (Role_Vendeur)
  | 'expense_today' // Dépense du jour (Role_Vendeur)
  | 'local_stock' // Stock local (Role_Vendeur)
  | 'ai_mic' // Micro IA (Role_Vendeur)
  | 'stock_ocr' // Stock OCR photo/PDF (Role_Magasinier)
  | 'stock_movements' // Mouvements de stock (Role_Magasinier)
  | 'stock_transfers' // Transferts (Role_Magasinier)
  | 'margin_reports' // Rapports de marge (Role_Comptable)
  | 'validate_expenses' // Validation des dépenses (Role_Comptable)
  | 'credits' // Crédits (Role_Comptable)
  | 'rag' // RAG (Role_Comptable)
  | 'multi_store_management' // Gestion multi-magasins (Role_Patron)
  | 'add_store' // Ajout de magasin, soumis au gating (Role_Patron)
  | 'net_profit'; // Profit net consolidé = Ventes − Dépenses (Role_Patron)

/** Une action affichable du Tableau_Bord_Adaptatif. */
export interface DashboardAction {
  /** Identifiant stable de l'action. */
  readonly id: DashboardActionId;
  /** Libellé en français (100 % FR — pilier produit). */
  readonly labelFr: string;
  /** Fonction RBAC requise pour présenter l'action (refus par défaut sinon). */
  readonly requiredFunction: AppFunction;
  /**
   * `true` si l'action est un **graphique financier global** (CA / profit / marge consolidés).
   * Le Role_Vendeur n'en contribue **jamais** (Req. 19.1, 19.8). Utilisé pour la documentation et
   * la vérification, le Role_Vendeur n'ayant simplement aucune action marquée ainsi.
   */
  readonly isGlobalFinancialChart: boolean;
}

/** Catalogue **fermé** des actions, indexé par identifiant. */
export const DASHBOARD_ACTIONS: Readonly<Record<DashboardActionId, DashboardAction>> = {
  pos: {
    id: 'pos',
    labelFr: 'Point de vente',
    requiredFunction: 'pos_sale',
    isGlobalFinancialChart: false,
  },
  expense_today: {
    id: 'expense_today',
    labelFr: 'Dépense du jour',
    requiredFunction: 'record_expense',
    isGlobalFinancialChart: false,
  },
  local_stock: {
    id: 'local_stock',
    labelFr: 'Stock local',
    requiredFunction: 'view_local_stock',
    isGlobalFinancialChart: false,
  },
  ai_mic: {
    id: 'ai_mic',
    labelFr: 'Micro IA',
    requiredFunction: 'ai_query',
    isGlobalFinancialChart: false,
  },
  stock_ocr: {
    id: 'stock_ocr',
    labelFr: 'Stock OCR (photo/PDF)',
    requiredFunction: 'manage_stock',
    isGlobalFinancialChart: false,
  },
  stock_movements: {
    id: 'stock_movements',
    labelFr: 'Mouvements de stock',
    requiredFunction: 'manage_stock',
    isGlobalFinancialChart: false,
  },
  stock_transfers: {
    id: 'stock_transfers',
    labelFr: 'Transferts',
    requiredFunction: 'manage_stock',
    isGlobalFinancialChart: false,
  },
  margin_reports: {
    id: 'margin_reports',
    labelFr: 'Rapports de marge',
    requiredFunction: 'view_margins',
    isGlobalFinancialChart: false,
  },
  validate_expenses: {
    id: 'validate_expenses',
    labelFr: 'Validation des dépenses',
    requiredFunction: 'validate_expense',
    isGlobalFinancialChart: false,
  },
  credits: {
    id: 'credits',
    labelFr: 'Crédits',
    requiredFunction: 'manage_credits',
    isGlobalFinancialChart: false,
  },
  rag: {
    id: 'rag',
    labelFr: 'Assistant (RAG)',
    requiredFunction: 'ai_query',
    isGlobalFinancialChart: false,
  },
  multi_store_management: {
    id: 'multi_store_management',
    labelFr: 'Gestion multi-magasins',
    requiredFunction: 'manage_stores',
    isGlobalFinancialChart: false,
  },
  add_store: {
    id: 'add_store',
    labelFr: 'Ajouter un magasin',
    requiredFunction: 'manage_stores',
    isGlobalFinancialChart: false,
  },
  net_profit: {
    id: 'net_profit',
    labelFr: 'Profit net consolidé',
    requiredFunction: 'view_financial_dashboard',
    // Vue financière consolidée (Ventes − Dépenses) : graphique financier global, propre au
    // Role_Patron (Req. 19.4). Jamais contribué par le Role_Vendeur (Req. 19.1, 19.8).
    isGlobalFinancialChart: true,
  },
};

/**
 * Rôles métier de la Req. 19 (regroupements de rôles RBAC, cf. glossaire des exigences).
 */
export type BusinessRole = 'vendeur' | 'magasinier' | 'comptable' | 'patron';

/** Ordre déterministe des rôles métier pour une union dédupliquée stable. */
const BUSINESS_ROLE_ORDER: readonly BusinessRole[] = [
  'vendeur',
  'magasinier',
  'comptable',
  'patron',
];

/**
 * Correspondance rôle RBAC → rôle(s) métier (glossaire des exigences) :
 *  - Role_Vendeur   = Caissier (`cashier`) + Commercial (`sales_rep`) ;
 *  - Role_Magasinier = Magasinier (`stock_keeper`) ;
 *  - Role_Comptable  = Comptable (`accountant`) ;
 *  - Role_Patron     = Propriétaire (`owner`) + Super Admin (`super_admin`).
 *
 * Le **Gestionnaire** (`manager`) n'est pas un rôle métier nommé par la Req. 19, mais c'est un
 * rôle RBAC reconnu disposant de l'ensemble des permissions d'exploitation quotidienne (vente,
 * stock, comptabilité). Pour ne **jamais** présenter un tableau de bord vide à un rôle reconnu
 * (la clause « aucun rôle reconnu » de la Req. 19.7 ne s'applique pas à lui), il est associé aux
 * rôles métier opérationnels { vendeur, magasinier, comptable }. L'union dédupliquée et le filtre
 * RBAC garantissent qu'il ne voit que des actions effectivement autorisées.
 */
const RBAC_TO_BUSINESS: Readonly<Record<Role, readonly BusinessRole[]>> = {
  cashier: ['vendeur'],
  sales_rep: ['vendeur'],
  stock_keeper: ['magasinier'],
  accountant: ['comptable'],
  owner: ['patron'],
  super_admin: ['patron'],
  manager: ['vendeur', 'magasinier', 'comptable'],
};

/**
 * Actions **primaires** présentées par le Tableau_Bord_Adaptatif pour chaque rôle métier
 * (Req. 19.1 à 19.4). Les actions non listées ici relèvent du Menu_Plus (fonctions secondaires).
 *
 * Le Role_Vendeur est volontairement limité aux quatre actions de la Req. 19.1, **sans** aucune
 * action marquée `isGlobalFinancialChart` : c'est la traduction directe de la suppression du
 * graphique financier global, maintenue y compris en cumul (Req. 19.8).
 */
const PRIMARY_ACTIONS_BY_BUSINESS_ROLE: Readonly<
  Record<BusinessRole, readonly DashboardActionId[]>
> = {
  vendeur: ['pos', 'expense_today', 'local_stock', 'ai_mic'],
  magasinier: ['stock_ocr', 'stock_movements', 'stock_transfers'],
  comptable: ['margin_reports', 'validate_expenses', 'credits', 'rag'],
  patron: ['multi_store_management', 'add_store', 'net_profit'],
};

/** Entrée du Menu_Plus : une fonction secondaire autorisée, éventuellement soumise au gating. */
export interface MenuPlusEntry {
  /** Fonction RBAC sous-jacente. */
  readonly function: AppFunction;
  /** Libellé en français. */
  readonly labelFr: string;
  /** Fonctionnalité gatée associée, le cas échéant (Req. 19.6). */
  readonly requiredFeature?: GatedFeature;
}

/**
 * Catalogue **ordonné** des fonctions secondaires candidates au Menu_Plus, indexé par
 * {@link AppFunction}. Une fonction n'apparaît dans le Menu_Plus que si :
 *  1. elle est **autorisée** par les rôles (RBAC, Req. 19.6) ;
 *  2. elle n'est **pas déjà** couverte par une action primaire affichée (évite les doublons) ;
 *  3. son éventuelle fonctionnalité gatée est incluse dans le palier courant (Gating, Req. 19.6).
 *
 * Les `platform_admin` / fonctions de structure restent présentées via le RBAC (réservées aux
 * rôles qui les accordent). Les fonctions cœur du MVP ne portent pas de `requiredFeature`
 * (disponibles dès le palier Free — cf. `gating.ts`).
 */
const MENU_PLUS_CATALOG: readonly MenuPlusEntry[] = [
  { function: 'pos_sale', labelFr: 'Point de vente' },
  { function: 'generate_invoice', labelFr: 'Factures' },
  { function: 'record_expense', labelFr: 'Dépenses' },
  { function: 'view_local_stock', labelFr: 'Stock local' },
  { function: 'ai_query', labelFr: 'Assistant IA' },
  { function: 'manage_stock', labelFr: 'Gestion du stock' },
  { function: 'manage_customers', labelFr: 'Clients' },
  { function: 'manage_credits', labelFr: 'Crédits clients' },
  { function: 'validate_expense', labelFr: 'Validation des dépenses' },
  { function: 'view_margins', labelFr: 'Rapports de marge' },
  {
    function: 'view_financial_dashboard',
    labelFr: 'Tableau de bord financier',
    requiredFeature: 'advanced_reports',
  },
  { function: 'manage_employees', labelFr: 'Employés' },
  { function: 'manage_stores', labelFr: 'Magasins' },
  { function: 'manage_subscription', labelFr: 'Abonnement' },
  { function: 'platform_admin', labelFr: 'Administration plateforme' },
];

/** Message FR affiché lorsqu'aucun rôle reconnu n'est attaché au magasin actif (Req. 19.7). */
export const NO_RECOGNIZED_ROLE_MESSAGE_FR =
  "Aucun rôle ne vous est attribué pour ce magasin. Contactez le propriétaire pour obtenir un accès.";

/** Paramètres de dérivation du Tableau_Bord_Adaptatif. */
export interface DashboardInput {
  /** Rôles RBAC de l'utilisateur pour le **magasin actif** (cumul possible, 0..n). */
  readonly roles: readonly Role[];
  /** Palier d'abonnement **effectif** (cf. `effectiveTier`). */
  readonly tier: Tier;
  /** Nombre de magasins déjà actifs pour le tenant (gating d'ajout de magasin — Req. 19.9). */
  readonly currentStoreCount: number;
}

/** Vue dérivée du Tableau_Bord_Adaptatif. */
export interface DashboardView {
  /** Actions primaires (union dédupliquée des rôles métier, filtrée RBAC) — Req. 19.1-19.4, 19.8. */
  readonly primaryActions: readonly DashboardAction[];
  /** Fonctions secondaires du Menu_Plus (RBAC + gating) — Req. 19.5, 19.6. */
  readonly menuPlus: readonly MenuPlusEntry[];
  /** Message FR si aucun rôle reconnu, sinon `null` (Req. 19.7). */
  readonly emptyMessage: string | null;
  /**
   * Décision d'ajout de magasin pour le contexte courant (Req. 19.9) : `allowed` ou refus
   * (`not_patron` / `subscription_limit`) avec message FR. Pertinent surtout pour le Role_Patron.
   */
  readonly addStore: AddStoreDecision;
}

/**
 * Rôles métier (dédupliqués) couverts par un ensemble de rôles RBAC, en ne retenant que les rôles
 * reconnus (refus par défaut pour toute chaîne inattendue, cohérent avec `domain/rbac.ts`).
 */
export function businessRolesFor(roles: readonly Role[]): readonly BusinessRole[] {
  const set = new Set<BusinessRole>();
  for (const role of roles) {
    if (!isRole(role)) {
      continue;
    }
    for (const business of RBAC_TO_BUSINESS[role]) {
      set.add(business);
    }
  }
  return BUSINESS_ROLE_ORDER.filter((b) => set.has(b));
}

/**
 * Dérive les **actions primaires** du Tableau_Bord_Adaptatif (Req. 19.1-19.4, 19.8).
 *
 * Construit l'**union dédupliquée** des actions primaires des rôles métier de l'utilisateur, dans
 * un ordre déterministe (rôles métier puis ordre de déclaration), puis applique un filtre **RBAC**
 * défensif : une action n'est conservée que si au moins un rôle l'autorise (refus par défaut).
 *
 * Le Role_Vendeur ne contribuant aucune action `isGlobalFinancialChart`, la suppression du
 * graphique financier global reste appliquée, y compris en cumul (Req. 19.8).
 */
export function derivePrimaryActions(roles: readonly Role[]): readonly DashboardAction[] {
  const seen = new Set<DashboardActionId>();
  const actions: DashboardAction[] = [];

  for (const business of businessRolesFor(roles)) {
    for (const id of PRIMARY_ACTIONS_BY_BUSINESS_ROLE[business]) {
      if (seen.has(id)) {
        continue;
      }
      const action = DASHBOARD_ACTIONS[id];
      // Filtre RBAC défensif : ne présenter que des actions effectivement autorisées (Req. 19.6).
      if (!isAuthorized(roles, action.requiredFunction)) {
        continue;
      }
      seen.add(id);
      actions.push(action);
    }
  }

  return actions;
}

/**
 * Dérive le **Menu_Plus** (fonctions secondaires) — Req. 19.5, 19.6.
 *
 * Pour chaque entrée du catalogue ordonné : présente la fonction **si et seulement si**
 *  - elle est autorisée par les rôles (RBAC) ;
 *  - elle n'est pas déjà couverte par une action primaire affichée (pas de doublon) ;
 *  - son éventuelle fonctionnalité gatée est incluse dans le palier courant (Gating).
 */
export function deriveMenuPlus(
  roles: readonly Role[],
  tier: Tier,
  primaryActions: readonly DashboardAction[] = derivePrimaryActions(roles),
): readonly MenuPlusEntry[] {
  const coveredFunctions = new Set<AppFunction>(
    primaryActions.map((a) => a.requiredFunction),
  );

  return MENU_PLUS_CATALOG.filter((entry) => {
    if (!isAuthorized(roles, entry.function)) {
      return false; // RBAC : refus par défaut.
    }
    if (coveredFunctions.has(entry.function)) {
      return false; // Déjà présentée comme action primaire.
    }
    if (entry.requiredFeature !== undefined && !isFeatureAllowed(tier, entry.requiredFeature)) {
      return false; // Gating : fonctionnalité non incluse dans le palier courant.
    }
    return true;
  });
}

/**
 * Dérive la vue complète du Tableau_Bord_Adaptatif (Req. 19).
 *
 * - Actions primaires : union dédupliquée filtrée RBAC (Req. 19.1-19.4, 19.8).
 * - Menu_Plus : fonctions secondaires, RBAC + gating (Req. 19.5, 19.6).
 * - `emptyMessage` : message FR si aucune action n'est dérivable d'un rôle reconnu (Req. 19.7).
 * - `addStore` : décision d'ajout de magasin (rôle Patron + gating), message FR si bloqué (Req. 19.9).
 *
 * Fonction **pure** : aucune écriture, aucune I/O — évaluable hors ligne depuis l'état local.
 */
export function deriveDashboard(input: DashboardInput): DashboardView {
  const primaryActions = derivePrimaryActions(input.roles);
  const menuPlus = deriveMenuPlus(input.roles, input.tier, primaryActions);

  // Req. 19.7 : aucun rôle reconnu (ou aucune action/fonction autorisée) ⇒ aucune action métier
  // présentée + message FR.
  const hasAnyAction = primaryActions.length > 0 || menuPlus.length > 0;
  const emptyMessage = hasAnyAction ? null : NO_RECOGNIZED_ROLE_MESSAGE_FR;

  const addStore = decideAddStore({
    roles: input.roles,
    tier: input.tier,
    currentStoreCount: input.currentStoreCount,
  });

  return { primaryActions, menuPlus, emptyMessage, addStore };
}
