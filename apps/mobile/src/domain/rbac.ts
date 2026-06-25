/**
 * Moteur RBAC à 7 rôles — logique de domaine pure (sans I/O).
 *
 * Le contrôle d'accès d'OpaysBiz repose sur **exactement 7 rôles** (steering
 * sécurité). Un utilisateur peut détenir un rôle **différent par magasin**
 * (`Employee.rolesByStore` — design.md § Data Models). L'autorisation est
 * évaluée pour le **magasin actif** : une fonction est autorisée **si et
 * seulement si** au moins un rôle attaché au magasin actif l'accorde
 * explicitement ; tout autre cas est **refusé par défaut** (deny-by-default).
 *
 * Ce module est volontairement **pur** : il n'écrit aucun audit et n'effectue
 * aucune I/O, de sorte qu'il s'applique à l'identique **hors ligne** depuis les
 * données de rôle persistées localement (Req. 8.5). L'écriture de l'entrée
 * d'audit sur refus est assurée par la couche Data (`RbacGuard`,
 * `data/rbac-guard.ts`) qui s'appuie sur ce moteur.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 8.1, 8.2, 8.3, 8.5
 */

/**
 * Les **7 rôles RBAC** reconnus par l'application, et eux seuls (Req. 8.1).
 *
 * Correspondance avec les libellés métier français (steering sécurité) :
 *  - `super_admin`  → Super Admin (équipe OpaysBiz)
 *  - `owner`        → Propriétaire
 *  - `manager`      → Gestionnaire
 *  - `cashier`      → Caissier
 *  - `stock_keeper` → Magasinier
 *  - `accountant`   → Comptable
 *  - `sales_rep`    → Commercial
 */
export const ROLES = [
  'super_admin',
  'owner',
  'manager',
  'cashier',
  'stock_keeper',
  'accountant',
  'sales_rep',
] as const;

/** Type union des 7 rôles RBAC (dérivé de {@link ROLES}). */
export type Role = (typeof ROLES)[number];

/** Ensemble des rôles reconnus, pour une appartenance en temps constant. */
const ROLE_SET: ReadonlySet<string> = new Set<string>(ROLES);

/**
 * Garde de type : `value` est-il **exactement** l'un des 7 rôles reconnus ?
 *
 * Toute chaîne hors de l'ensemble des 7 rôles est rejetée (Req. 8.1).
 */
export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && ROLE_SET.has(value);
}

/**
 * Fonctions applicatives soumises au contrôle d'accès.
 *
 * Granularité alignée sur les capacités métier de l'App_Mobile (POS, stock,
 * dépenses, clients/crédits, factures, pilotage, administration plateforme).
 * Le tableau de bord adaptatif (tâche 20) et le gating (tâche 11) consomment ce
 * même vocabulaire de fonctions.
 */
export type AppFunction =
  | 'pos_sale' // Enregistrer une vente (POS tactile/vocal)
  | 'generate_invoice' // Générer / partager une facture
  | 'record_expense' // Saisir une dépense (« dépense du jour »)
  | 'view_local_stock' // Consulter le stock local du magasin actif
  | 'ai_query' // Requête IA / micro (RAG)
  | 'manage_stock' // Mouvements de stock & approvisionnement
  | 'manage_customers' // Créer / modifier des fiches clients
  | 'manage_credits' // Gérer crédits & remboursements clients
  | 'validate_expense' // Valider/contrôler les dépenses (comptabilité)
  | 'view_margins' // Consulter la Marge_Nette (rentabilité OHADA)
  | 'view_financial_dashboard' // Graphiques financiers globaux
  | 'manage_employees' // Créer/modifier les employés & attribuer un rôle
  | 'manage_stores' // Ajouter / piloter les magasins
  | 'manage_subscription' // Gérer l'abonnement (palier)
  | 'platform_admin'; // Administration plateforme (équipe OpaysBiz)

/** Ensemble complet des fonctions applicatives (utile aux tests d'exhaustivité). */
export const ALL_APP_FUNCTIONS: readonly AppFunction[] = [
  'pos_sale',
  'generate_invoice',
  'record_expense',
  'view_local_stock',
  'ai_query',
  'manage_stock',
  'manage_customers',
  'manage_credits',
  'validate_expense',
  'view_margins',
  'view_financial_dashboard',
  'manage_employees',
  'manage_stores',
  'manage_subscription',
  'platform_admin',
] as const;

/**
 * Matrice de permissions : pour chaque rôle, l'ensemble **fermé** des fonctions
 * qu'il accorde explicitement. Tout ce qui n'y figure pas est refusé par défaut.
 *
 * Principes appliqués (steering sécurité + design.md) :
 *  - **`super_admin`** (équipe OpaysBiz) administre la plateforme et la structure
 *    (employés, magasins, abonnement) mais n'a **PAS** accès aux données
 *    financières sensibles des tenants : ni `view_margins`, ni
 *    `view_financial_dashboard` (steering sécurité, exigence explicite).
 *  - **`owner`** (Propriétaire) : accès complet au périmètre de son tenant, y
 *    compris financier ; pas d'administration plateforme.
 *  - **`manager`** (Gestionnaire) : exploitation quotidienne complète, hors
 *    structure organisationnelle (employés/magasins/abonnement) et hors
 *    plateforme.
 *  - **`cashier`** (Caissier — Role_Vendeur) : cœur vente terrain
 *    { POS, dépense du jour, stock local, micro IA } + édition de facture, sans
 *    graphique financier.
 *  - **`sales_rep`** (Commercial — Role_Vendeur) : cœur vente terrain + relation
 *    client (clients & crédits), sans graphique financier.
 *  - **`stock_keeper`** (Magasinier) : gestion du stock & approvisionnement +
 *    consultation du stock + micro IA.
 *  - **`accountant`** (Comptable) : marges, validation des dépenses, crédits,
 *    saisie de dépense et micro IA.
 */
const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<AppFunction>>> = {
  super_admin: new Set<AppFunction>([
    'manage_employees',
    'manage_stores',
    'manage_subscription',
    'platform_admin',
  ]),
  owner: new Set<AppFunction>([
    'pos_sale',
    'generate_invoice',
    'record_expense',
    'view_local_stock',
    'ai_query',
    'manage_stock',
    'manage_customers',
    'manage_credits',
    'validate_expense',
    'view_margins',
    'view_financial_dashboard',
    'manage_employees',
    'manage_stores',
    'manage_subscription',
  ]),
  manager: new Set<AppFunction>([
    'pos_sale',
    'generate_invoice',
    'record_expense',
    'view_local_stock',
    'ai_query',
    'manage_stock',
    'manage_customers',
    'manage_credits',
    'validate_expense',
    'view_margins',
    'view_financial_dashboard',
  ]),
  cashier: new Set<AppFunction>([
    'pos_sale',
    'generate_invoice',
    'record_expense',
    'view_local_stock',
    'ai_query',
  ]),
  stock_keeper: new Set<AppFunction>([
    'view_local_stock',
    'manage_stock',
    'ai_query',
  ]),
  accountant: new Set<AppFunction>([
    'record_expense',
    'validate_expense',
    'manage_credits',
    'view_margins',
    'view_financial_dashboard',
    'ai_query',
  ]),
  sales_rep: new Set<AppFunction>([
    'pos_sale',
    'generate_invoice',
    'record_expense',
    'view_local_stock',
    'ai_query',
    'manage_customers',
    'manage_credits',
  ]),
};

/**
 * Décide si l'exécution de `fn` est autorisée pour l'ensemble de rôles `roles`
 * (les rôles attachés au **magasin actif**).
 *
 * Sémantique **refus par défaut** (Req. 8.2) : renvoie `true` **si et seulement
 * si** au moins un rôle de `roles` accorde explicitement `fn` dans la matrice de
 * permissions ; renvoie `false` dans tous les autres cas, notamment :
 *  - `roles` vide (aucun rôle pour le magasin actif) ;
 *  - un rôle inattendu (filtré par {@link isRole}) ;
 *  - une fonction qu'aucun des rôles n'accorde.
 *
 * Fonction **pure** : applicable hors ligne depuis les rôles persistés
 * localement (Req. 8.5).
 *
 * @param roles Rôles de l'utilisateur pour le magasin actif (0..n — cumul possible).
 * @param fn    Fonction applicative déclenchée.
 */
export function isAuthorized(roles: readonly Role[], fn: AppFunction): boolean {
  for (const role of roles) {
    // Garde défensive : ne jamais accorder un accès via un rôle non reconnu.
    if (!isRole(role)) {
      continue;
    }
    if (ROLE_PERMISSIONS[role].has(fn)) {
      return true;
    }
  }
  return false;
}

/**
 * Rôles applicables au **magasin actif**, calculés depuis les rôles persistés
 * localement (`rolesByStore` : un rôle par magasin — design.md).
 *
 * À appeler lors d'un **changement de magasin actif** (Req. 8.3) pour recalculer
 * les permissions : seuls les rôles du `activeStoreId` sont retournés, et tout
 * rôle non reconnu est écarté (refus par défaut, Req. 8.1/8.2).
 *
 * @returns un tableau de 0 ou 1 rôle (un seul rôle par magasin), prêt à être
 * passé à {@link isAuthorized}.
 */
export function rolesForActiveStore(
  rolesByStore: Readonly<Record<string, Role>>,
  activeStoreId: string,
): Role[] {
  const role = rolesByStore[activeStoreId];
  return isRole(role) ? [role] : [];
}

/**
 * Variante de convenance : autorise `fn` directement à partir des rôles par
 * magasin et du magasin actif, en recalculant les rôles applicables
 * (Req. 8.2/8.3). Équivaut à `isAuthorized(rolesForActiveStore(...), fn)`.
 */
export function isAuthorizedForActiveStore(
  rolesByStore: Readonly<Record<string, Role>>,
  activeStoreId: string,
  fn: AppFunction,
): boolean {
  return isAuthorized(rolesForActiveStore(rolesByStore, activeStoreId), fn);
}
