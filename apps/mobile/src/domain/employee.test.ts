/**
 * Tests unitaires — validation des fiches employés (domaine pur, tâche 10.4).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 8.7 (un rôle par magasin parmi les 7 rôles), 8.8 (rejet d'une création
 * incomplète en nommant le champ manquant en français).
 *
 * Ces tests d'exemples couvrent les cas nominaux et les bords (nom manquant/trop long,
 * attribution de rôle absente, rôle hors des 7 rôles reconnus, identifiant de magasin vide).
 * Le test de propriété nommé (Property 21) relève de la tâche 10.5 et n'est pas couvert ici.
 */
import { describe, it, expect } from '@jest/globals';

import {
  EMPLOYEE_NAME_MAX_LENGTH,
  EMPTY_STORE_ID_MESSAGE,
  MISSING_NAME_MESSAGE,
  MISSING_ROLES_MESSAGE,
  NAME_TOO_LONG_MESSAGE,
  validateEmployeeInput,
} from './employee';

describe('validateEmployeeInput — cas valides (Req. 8.7)', () => {
  it('accepte une fiche avec nom et un rôle par magasin parmi les 7 rôles', () => {
    const result = validateEmployeeInput({
      name: 'Aline Mbao',
      rolesByStore: { 'store-1': 'cashier' },
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.name).toBe('Aline Mbao');
      expect(result.value.rolesByStore).toEqual({ 'store-1': 'cashier' });
    }
  });

  it('accepte un rôle différent par magasin (cumul multi-magasins)', () => {
    const result = validateEmployeeInput({
      name: 'Jean',
      rolesByStore: { 'store-1': 'manager', 'store-2': 'stock_keeper' },
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.rolesByStore).toEqual({
        'store-1': 'manager',
        'store-2': 'stock_keeper',
      });
    }
  });

  it('normalise le nom en supprimant les espaces de bordure', () => {
    const result = validateEmployeeInput({
      name: '  Sophie  ',
      rolesByStore: { 'store-1': 'sales_rep' },
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.name).toBe('Sophie');
    }
  });

  it('accepte un nom de longueur maximale', () => {
    const result = validateEmployeeInput({
      name: 'a'.repeat(EMPLOYEE_NAME_MAX_LENGTH),
      rolesByStore: { 'store-1': 'accountant' },
    });
    expect(result.valid).toBe(true);
  });
});

describe('validateEmployeeInput — rejets nommant le champ fautif (Req. 8.8)', () => {
  it('rejette un nom absent en nommant le champ « nom »', () => {
    const result = validateEmployeeInput({ rolesByStore: { 'store-1': 'cashier' } });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('nom');
      expect(result.message).toBe(MISSING_NAME_MESSAGE);
    }
  });

  it('rejette un nom vide ou uniquement des espaces', () => {
    for (const name of ['', '   ']) {
      const result = validateEmployeeInput({ name, rolesByStore: { 'store-1': 'cashier' } });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.field).toBe('nom');
      }
    }
  });

  it('rejette un nom trop long', () => {
    const result = validateEmployeeInput({
      name: 'a'.repeat(EMPLOYEE_NAME_MAX_LENGTH + 1),
      rolesByStore: { 'store-1': 'cashier' },
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('nom');
      expect(result.message).toBe(NAME_TOO_LONG_MESSAGE);
    }
  });

  it('rejette une fiche sans aucune attribution de rôle', () => {
    for (const rolesByStore of [undefined, null, {}]) {
      const result = validateEmployeeInput({ name: 'Marc', rolesByStore });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.field).toBe('rolesByStore');
        expect(result.message).toBe(MISSING_ROLES_MESSAGE);
      }
    }
  });

  it('rejette un rôle hors des 7 rôles reconnus en nommant le magasin (Req. 8.7)', () => {
    const result = validateEmployeeInput({
      name: 'Paul',
      rolesByStore: { 'store-1': 'superviseur' },
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('rolesByStore');
      expect(result.message).toContain('store-1');
      expect(result.message).toContain('superviseur');
    }
  });

  it('rejette un identifiant de magasin vide', () => {
    const result = validateEmployeeInput({
      name: 'Paul',
      rolesByStore: { '': 'cashier' },
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('rolesByStore');
      expect(result.message).toBe(EMPTY_STORE_ID_MESSAGE);
    }
  });

  it('rejette dès qu’un seul rôle parmi plusieurs est invalide', () => {
    const result = validateEmployeeInput({
      name: 'Paul',
      rolesByStore: { 'store-1': 'cashier', 'store-2': 'patron' },
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('rolesByStore');
      expect(result.message).toContain('store-2');
    }
  });
});
