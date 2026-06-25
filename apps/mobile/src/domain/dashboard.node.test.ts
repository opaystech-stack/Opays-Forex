/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 54 : Dérivation des actions du Tableau_Bord_Adaptatif
 * (tâche 20.2).
 *
 * Feature: mobile-expo-rewrite, Property 54: Dérivation des actions du tableau de bord adaptatif :
 * pour toute combinaison de rôles pour le magasin actif, les actions présentées sont l'union
 * dédupliquée des actions autorisées par ces rôles ; pour le Role_Vendeur seul, l'ensemble est
 * exactement { POS, dépense du jour, stock local, micro IA } sans graphique financier global ; si
 * le Role_Vendeur fait partie d'un cumul, la suppression des graphiques financiers issue de la
 * contribution du vendeur reste appliquée.
 *
 * **Validates: Requirements 19.1, 19.8**
 *
 * Logique pure du domaine (`derivePrimaryActions`, src/domain/dashboard.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { isAuthorized, isRole, ROLES, type AppFunction, type Role } from './rbac';
import {
  DASHBOARD_ACTIONS,
  derivePrimaryActions,
  type DashboardActionId,
} from './dashboard';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Rôles métier (Req. 19) — ordre déterministe pour une union dédupliquée stable. */
type BusinessRole = 'vendeur' | 'magasinier' | 'comptable' | 'patron';
const BUSINESS_ROLE_ORDER: readonly BusinessRole[] = [
  'vendeur',
  'magasinier',
  'comptable',
  'patron',
];

/**
 * Oracle indépendant : correspondance rôle RBAC → rôle(s) métier (glossaire Req. 19).
 * Réécrit ici (et non importé) afin que le test ne se contente pas de refléter l'implémentation.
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

/** Oracle : actions primaires (ids) par rôle métier (Req. 19.1-19.4). */
const PRIMARY_BY_BUSINESS: Readonly<Record<BusinessRole, readonly DashboardActionId[]>> = {
  vendeur: ['pos', 'expense_today', 'local_stock', 'ai_mic'],
  magasinier: ['stock_ocr', 'stock_movements', 'stock_transfers'],
  comptable: ['margin_reports', 'validate_expenses', 'credits', 'rag'],
  patron: ['multi_store_management', 'add_store', 'net_profit'],
};

/** Les 4 actions EXACTES du Role_Vendeur (Req. 19.1), sans graphique financier global. */
const VENDEUR_ACTION_IDS: readonly DashboardActionId[] = [
  'pos',
  'expense_today',
  'local_stock',
  'ai_mic',
];

/** Rôles métier dédupliqués couverts par un ensemble de rôles RBAC (oracle indépendant). */
function businessRolesOracle(roles: readonly Role[]): Set<BusinessRole> {
  const set = new Set<BusinessRole>();
  for (const role of roles) {
    if (!isRole(role)) {
      continue;
    }
    for (const business of RBAC_TO_BUSINESS[role]) {
      set.add(business);
    }
  }
  return set;
}

/**
 * Oracle de l'union dédupliquée filtrée RBAC : reconstruit la liste d'ids attendue dans l'ordre
 * déterministe (ordre des rôles métier, puis ordre de déclaration), en sautant les doublons et les
 * actions non autorisées par les rôles (refus par défaut).
 */
function expectedActionIds(roles: readonly Role[]): DashboardActionId[] {
  const businesses = businessRolesOracle(roles);
  const seen = new Set<DashboardActionId>();
  const ids: DashboardActionId[] = [];
  for (const business of BUSINESS_ROLE_ORDER) {
    if (!businesses.has(business)) {
      continue;
    }
    for (const id of PRIMARY_BY_BUSINESS[business]) {
      if (seen.has(id)) {
        continue;
      }
      const required: AppFunction = DASHBOARD_ACTIONS[id].requiredFunction;
      if (!isAuthorized(roles, required)) {
        continue;
      }
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/** Génère une combinaison arbitraire de rôles pour le magasin actif (cumul 0..n, doublons inclus). */
const rolesArb: fc.Arbitrary<Role[]> = fc.array(fc.constantFrom(...ROLES), {
  maxLength: 5,
});

describe('Property 54 — Dérivation des actions du tableau de bord adaptatif (Req. 19.1, 19.8)', () => {
  // Feature: mobile-expo-rewrite, Property 54: Dérivation des actions du tableau de bord adaptatif
  it("présente l'union dédupliquée autorisée ; Role_Vendeur seul = {POS, dépense, stock local, micro IA} sans graphique financier, suppression maintenue en cumul", () => {
    fc.assert(
      fc.property(rolesArb, (roles) => {
        const actions = derivePrimaryActions(roles);
        const ids = actions.map((a) => a.id);

        // (1) Union dédupliquée autorisée : correspond exactement à l'oracle (ids + ordre).
        expect(ids).toEqual(expectedActionIds(roles));

        // (2) Déduplication stricte : aucun identifiant répété (Req. 19.8).
        expect(new Set(ids).size).toBe(ids.length);

        // (3) Filtre RBAC : chaque action présentée est effectivement autorisée (refus par défaut).
        for (const action of actions) {
          expect(isAuthorized(roles, action.requiredFunction)).toBe(true);
        }

        const businesses = businessRolesOracle(roles);

        // (4) Role_Vendeur SEUL ⇒ exactement les 4 actions, sans graphique financier global (19.1).
        const isVendeurOnly = businesses.size === 1 && businesses.has('vendeur');
        if (isVendeurOnly) {
          expect(ids).toEqual([...VENDEUR_ACTION_IDS]);
          expect(actions.some((a) => a.isGlobalFinancialChart)).toBe(false);
        }

        // (5) Cumul incluant le Role_Vendeur ⇒ la suppression du graphique financier propre au
        // vendeur reste appliquée : aucune des 4 actions du vendeur n'est un graphique financier,
        // et un graphique financier ne peut apparaître QUE via une autre contribution (Patron) —
        // jamais via le vendeur (Req. 19.8).
        if (businesses.has('vendeur')) {
          for (const id of VENDEUR_ACTION_IDS) {
            expect(DASHBOARD_ACTIONS[id].isGlobalFinancialChart).toBe(false);
          }
          if (actions.some((a) => a.isGlobalFinancialChart)) {
            expect(businesses.has('patron')).toBe(true);
          }
        }
      }),
      {
        numRuns: NUM_RUNS,
        examples: [
          [['cashier']],
          [['sales_rep']],
          [['cashier', 'sales_rep']],
          [['cashier', 'owner']],
          [['cashier', 'stock_keeper', 'accountant']],
          [['manager']],
          [[]],
        ],
      },
    );
  });
});
