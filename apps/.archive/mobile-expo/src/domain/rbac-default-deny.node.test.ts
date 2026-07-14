/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 20 : Autorisation RBAC par refus par défaut (tâche 10.3).
 *
 * **Validates: Requirements 8.2, 8.3, 8.5, 19.6**
 *
 * Feature: mobile-expo-rewrite, Property 20: Pour tout ensemble de rôles (du magasin actif, évalué
 * y compris hors ligne depuis les données locales) et toute fonction, l'exécution est autorisée si
 * et seulement si au moins un rôle accorde explicitement l'accès à cette fonction ; tout autre cas
 * est refusé par défaut.
 *
 * Oracle de référence indépendant
 * --------------------------------
 * La sémantique « accorde explicitement » est ancrée par une COPIE de référence de la matrice de
 * permissions (REFERENCE_PERMISSIONS), reproduite ici depuis la conception (design.md § RBAC +
 * steering sécurité), et NON importée du module testé. La décision attendue pour un ensemble de
 * rôles est donc l'UNION des octrois individuels (« il existe un rôle reconnu de l'ensemble qui
 * accorde la fonction »). Un ensemble vide, des rôles non reconnus, ou une fonction qu'aucun rôle
 * n'accorde mènent tous au refus (deny-by-default).
 *
 * Couverture des exigences :
 *   - 8.2  : autoriser ssi un rôle accorde l'accès, refuser par défaut sinon (propriété centrale).
 *   - 8.3  : le recalcul au changement de magasin actif = évaluation des seuls rôles du magasin
 *            actif ; on exerce `isAuthorizedForActiveStore`/`rolesForActiveStore`.
 *   - 8.5  : moteur pur (sans I/O), donc applicable à l'identique hors ligne.
 *   - 19.6 : le Menu_Plus respecte ce même RBAC pour chaque fonction présentée (même oracle).
 *
 * Le moteur RBAC pur (`domain/rbac.ts`) n'a aucune dépendance native/navigateur : ce test tourne
 * dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  ALL_APP_FUNCTIONS,
  ROLES,
  isAuthorized,
  isAuthorizedForActiveStore,
  rolesForActiveStore,
  type AppFunction,
  type Role,
} from './rbac';

/** Nombre minimal d'itérations exigé pour une propriété (≥ 100). */
const NUM_RUNS = 300;

/**
 * Copie de RÉFÉRENCE de la matrice de permissions (oracle indépendant du module testé).
 * Reflète design.md § RBAC + steering sécurité :
 *  - `super_admin` administre la plateforme/structure SANS accès financier sensible des tenants.
 *  - `owner` couvre tout le périmètre tenant (financier inclus), hors plateforme.
 *  - `manager` exploite le quotidien complet, hors structure et hors plateforme.
 *  - `cashier`/`sales_rep` (Role_Vendeur) : cœur vente terrain, sans graphique financier.
 *  - `stock_keeper` : stock & appro + consultation + micro IA.
 *  - `accountant` : marges, validation de dépense, crédits, dépense, micro IA.
 */
const REFERENCE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<AppFunction>>> = {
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
  stock_keeper: new Set<AppFunction>(['view_local_stock', 'manage_stock', 'ai_query']),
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

const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(ROLES);

/**
 * Octroi attendu (oracle) pour un ensemble de rôles : refus par défaut, autorisé SSI au moins un
 * rôle RECONNU de l'ensemble accorde explicitement la fonction (union des octrois individuels).
 * Tout rôle non reconnu est ignoré (jamais source d'octroi).
 */
function expectedAuthorized(roles: readonly string[], fn: AppFunction): boolean {
  return roles.some(
    (role) => KNOWN_ROLES.has(role) && REFERENCE_PERMISSIONS[role as Role].has(fn),
  );
}

/** Générateur d'un rôle, mêlant rôles valides et chaînes « pièges » non reconnues. */
const arbMaybeRole = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom<string>(...ROLES) },
  {
    weight: 1,
    arbitrary: fc.constantFrom<string>('boss', 'admin', 'Owner', 'CASHIER', 'root', '', 'caissier'),
  },
);

/** Ensemble de rôles (0..n) : couvre l'ensemble vide (refus par défaut) et le cumul de rôles. */
const arbRoleSet = fc.array(arbMaybeRole, { maxLength: 5 });

const arbFunction = fc.constantFrom<AppFunction>(...ALL_APP_FUNCTIONS);

describe('Property 20 — Autorisation RBAC par refus par défaut (Req. 8.2, 8.3, 8.5, 19.6)', () => {
  it('autorise une (rôles, fonction) SI ET SEULEMENT SI un rôle reconnu accorde explicitement la fonction', () => {
    fc.assert(
      fc.property(arbRoleSet, arbFunction, fc.string({ minLength: 1 }), (roles, fn, storeId) => {
        const expected = expectedAuthorized(roles, fn);

        // (8.2) Équivalence stricte avec l'oracle d'union + refus par défaut.
        expect(isAuthorized(roles as Role[], fn)).toBe(expected);

        // (8.3) Le recalcul au changement de magasin actif = évaluation des seuls rôles du
        // magasin actif. On place le 1er rôle (s'il existe) sur le magasin actif : la décision
        // par magasin doit coïncider avec l'oracle restreint à ce seul rôle.
        const activeRole = roles[0];
        const rolesByStore =
          activeRole === undefined ? {} : { [storeId]: activeRole as Role };
        const expectedActive =
          activeRole === undefined ? false : expectedAuthorized([activeRole], fn);

        expect(rolesForActiveStore(rolesByStore, storeId)).toEqual(
          activeRole !== undefined && KNOWN_ROLES.has(activeRole) ? [activeRole] : [],
        );
        expect(isAuthorizedForActiveStore(rolesByStore, storeId, fn)).toBe(expectedActive);

        // (8.3) Un magasin sans rôle attribué → refus par défaut, quelle que soit la fonction.
        expect(isAuthorizedForActiveStore(rolesByStore, `${storeId}-absent`, fn)).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
