/**
 * Tests unitaires (exemples) du moteur RBAC pur — `domain/rbac.ts`.
 *
 * Couvre les exigences de la tâche 10.1 :
 *  - 8.1 : reconnaître exactement les 7 rôles, et aucun autre.
 *  - 8.2 : autoriser ssi un rôle du magasin actif l'accorde, refuser par défaut sinon.
 *  - 8.3 : recalculer les rôles applicables au changement de magasin actif.
 *  - 8.5 : évaluation purement locale (sans I/O), donc applicable hors ligne.
 *
 * Feature: mobile-expo-rewrite
 */
import { describe, it, expect } from '@jest/globals';
import {
  ALL_APP_FUNCTIONS,
  isAuthorized,
  isAuthorizedForActiveStore,
  isRole,
  ROLES,
  rolesForActiveStore,
  type Role,
} from './rbac';

describe('Moteur RBAC — ensemble des rôles (Req. 8.1)', () => {
  it('reconnaît exactement les 7 rôles attendus', () => {
    expect([...ROLES].sort()).toEqual(
      [
        'accountant',
        'cashier',
        'manager',
        'owner',
        'sales_rep',
        'stock_keeper',
        'super_admin',
      ].sort(),
    );
    expect(ROLES).toHaveLength(7);
  });

  it('valide chacun des 7 rôles via isRole', () => {
    for (const role of ROLES) {
      expect(isRole(role)).toBe(true);
    }
  });

  it("rejette toute chaîne hors de l'ensemble des 7 rôles", () => {
    for (const bogus of ['', 'admin', 'Owner', 'OWNER', 'boss', 'caissier', 'root']) {
      expect(isRole(bogus)).toBe(false);
    }
  });

  it('rejette les valeurs non chaîne', () => {
    for (const bogus of [null, undefined, 42, {}, [], true]) {
      expect(isRole(bogus)).toBe(false);
    }
  });
});

describe('Moteur RBAC — refus par défaut (Req. 8.2)', () => {
  it("refuse toute fonction lorsqu'aucun rôle n'est fourni", () => {
    for (const fn of ALL_APP_FUNCTIONS) {
      expect(isAuthorized([], fn)).toBe(false);
    }
  });

  it("refuse via un rôle non reconnu (cast forcé), même pour une fonction courante", () => {
    const bogusRoles = ['boss'] as unknown as Role[];
    expect(isAuthorized(bogusRoles, 'pos_sale')).toBe(false);
  });

  it('autorise une fonction dès qu’un rôle de l’ensemble l’accorde (cumul)', () => {
    // cashier seul n'accorde pas manage_stock ; stock_keeper oui → l'union autorise.
    expect(isAuthorized(['cashier'], 'manage_stock')).toBe(false);
    expect(isAuthorized(['cashier', 'stock_keeper'], 'manage_stock')).toBe(true);
  });

  it('accorde au caissier le cœur vente terrain, sans graphique financier', () => {
    expect(isAuthorized(['cashier'], 'pos_sale')).toBe(true);
    expect(isAuthorized(['cashier'], 'record_expense')).toBe(true);
    expect(isAuthorized(['cashier'], 'view_local_stock')).toBe(true);
    expect(isAuthorized(['cashier'], 'ai_query')).toBe(true);
    expect(isAuthorized(['cashier'], 'view_financial_dashboard')).toBe(false);
    expect(isAuthorized(['cashier'], 'view_margins')).toBe(false);
    expect(isAuthorized(['cashier'], 'manage_employees')).toBe(false);
  });

  it('réserve l’administration plateforme au super_admin', () => {
    expect(isAuthorized(['super_admin'], 'platform_admin')).toBe(true);
    for (const role of ROLES) {
      if (role !== 'super_admin') {
        expect(isAuthorized([role], 'platform_admin')).toBe(false);
      }
    }
  });

  it("n'expose jamais les données financières sensibles au super_admin (steering sécurité)", () => {
    expect(isAuthorized(['super_admin'], 'view_margins')).toBe(false);
    expect(isAuthorized(['super_admin'], 'view_financial_dashboard')).toBe(false);
  });

  it('accorde au propriétaire le périmètre financier de son tenant', () => {
    expect(isAuthorized(['owner'], 'view_margins')).toBe(true);
    expect(isAuthorized(['owner'], 'view_financial_dashboard')).toBe(true);
    expect(isAuthorized(['owner'], 'manage_employees')).toBe(true);
    expect(isAuthorized(['owner'], 'platform_admin')).toBe(false);
  });

  it('limite le magasinier à la gestion du stock', () => {
    expect(isAuthorized(['stock_keeper'], 'manage_stock')).toBe(true);
    expect(isAuthorized(['stock_keeper'], 'view_local_stock')).toBe(true);
    expect(isAuthorized(['stock_keeper'], 'pos_sale')).toBe(false);
    expect(isAuthorized(['stock_keeper'], 'view_margins')).toBe(false);
  });

  it('accorde au comptable marges, validation de dépense et crédits', () => {
    expect(isAuthorized(['accountant'], 'view_margins')).toBe(true);
    expect(isAuthorized(['accountant'], 'validate_expense')).toBe(true);
    expect(isAuthorized(['accountant'], 'manage_credits')).toBe(true);
    expect(isAuthorized(['accountant'], 'pos_sale')).toBe(false);
    expect(isAuthorized(['accountant'], 'manage_stock')).toBe(false);
  });

  it('accorde au commercial la relation client en plus du cœur vente', () => {
    expect(isAuthorized(['sales_rep'], 'pos_sale')).toBe(true);
    expect(isAuthorized(['sales_rep'], 'manage_customers')).toBe(true);
    expect(isAuthorized(['sales_rep'], 'manage_credits')).toBe(true);
    expect(isAuthorized(['sales_rep'], 'view_financial_dashboard')).toBe(false);
  });
});

describe('Moteur RBAC — recalcul au changement de magasin actif (Req. 8.3)', () => {
  const rolesByStore: Record<string, Role> = {
    'store-1': 'cashier',
    'store-2': 'manager',
  };

  it('retourne le rôle du magasin actif', () => {
    expect(rolesForActiveStore(rolesByStore, 'store-1')).toEqual(['cashier']);
    expect(rolesForActiveStore(rolesByStore, 'store-2')).toEqual(['manager']);
  });

  it('retourne aucun rôle pour un magasin sans rôle attribué', () => {
    expect(rolesForActiveStore(rolesByStore, 'store-3')).toEqual([]);
  });

  it('change la décision d’autorisation selon le magasin actif', () => {
    // view_margins : refusé sur store-1 (cashier), autorisé sur store-2 (manager).
    expect(isAuthorizedForActiveStore(rolesByStore, 'store-1', 'view_margins')).toBe(false);
    expect(isAuthorizedForActiveStore(rolesByStore, 'store-2', 'view_margins')).toBe(true);
    // Magasin sans rôle → refus par défaut.
    expect(isAuthorizedForActiveStore(rolesByStore, 'store-3', 'pos_sale')).toBe(false);
  });

  it('écarte un rôle persisté non reconnu (refus par défaut)', () => {
    const corrupted = { 'store-x': 'boss' } as unknown as Record<string, Role>;
    expect(rolesForActiveStore(corrupted, 'store-x')).toEqual([]);
    expect(isAuthorizedForActiveStore(corrupted, 'store-x', 'pos_sale')).toBe(false);
  });
});
