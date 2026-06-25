/**
 * Tests unitaires — validation d'approvisionnement (domaine pur, tâche 23.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 13.1, 13.2, 13.3, 13.4, 13.6
 *
 * Couvre les cas d'exemple et les bornes de `validateSupplyInput`. Le test de propriété nommé
 * (Property 35 / Property 36) relève des tâches 23.2 / 23.3 et n'est pas implémenté ici.
 */
import { describe, it, expect } from '@jest/globals';

import {
  SUPPLY_MAX_QTY,
  SUPPLY_MAX_UNIT_COST_MINOR,
  SUPPLY_MIN_QTY,
  SUPPLY_MIN_UNIT_COST_MINOR,
  validateSupplyInput,
} from './supply';

describe('validateSupplyInput — origine mutuellement exclusive (Req. 13.1, 13.2, 13.3)', () => {
  it('accepte un import étranger (Pays_Import seul) et normalise l’origine', () => {
    const result = validateSupplyInput({
      productId: 'p1',
      qty: 10,
      unitCostMinor: 500,
      currency: 'CDF',
      importCountry: '  Chine  ',
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.origin).toEqual({ type: 'import', importCountry: 'Chine' });
    }
  });

  it('accepte un achat local (Fournisseur seul)', () => {
    const result = validateSupplyInput({
      productId: 'p1',
      qty: 10,
      unitCostMinor: 500,
      currency: 'CDF',
      supplier: 'Grossiste',
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.origin).toEqual({ type: 'local', supplier: 'Grossiste' });
    }
  });

  it('rejette l’absence d’origine en nommant le champ « origine »', () => {
    const result = validateSupplyInput({ productId: 'p1', qty: 10, unitCostMinor: 500, currency: 'CDF' });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.field).toBe('origine');
  });

  it('rejette une origine ambiguë (les deux champs renseignés)', () => {
    const result = validateSupplyInput({
      productId: 'p1',
      qty: 10,
      unitCostMinor: 500,
      currency: 'CDF',
      importCountry: 'Chine',
      supplier: 'Grossiste',
    });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.field).toBe('origine');
  });
});

describe('validateSupplyInput — bornes de quantité et de coût (Req. 13.4)', () => {
  const base = { productId: 'p1', currency: 'CDF', supplier: 'Grossiste' } as const;

  it('accepte les bornes minimales et maximales', () => {
    expect(
      validateSupplyInput({ ...base, qty: SUPPLY_MIN_QTY, unitCostMinor: SUPPLY_MIN_UNIT_COST_MINOR }).valid,
    ).toBe(true);
    expect(
      validateSupplyInput({ ...base, qty: SUPPLY_MAX_QTY, unitCostMinor: SUPPLY_MAX_UNIT_COST_MINOR }).valid,
    ).toBe(true);
  });

  it('rejette une quantité nulle, négative, hors borne haute ou non entière', () => {
    for (const qty of [0, -1, SUPPLY_MAX_QTY + 1, 3.5]) {
      const result = validateSupplyInput({ ...base, qty, unitCostMinor: 500 });
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.field).toBe('quantité');
    }
  });

  it('rejette un coût unitaire nul, hors borne haute ou non entier', () => {
    for (const unitCostMinor of [0, SUPPLY_MAX_UNIT_COST_MINOR + 1, 1.25]) {
      const result = validateSupplyInput({ ...base, qty: 5, unitCostMinor });
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.field).toBe('coût unitaire');
    }
  });
});

describe('validateSupplyInput — autres champs', () => {
  it('rejette un article manquant', () => {
    const result = validateSupplyInput({ qty: 5, unitCostMinor: 500, currency: 'CDF', supplier: 'G' });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.field).toBe('article');
  });

  it('rejette une devise non ISO 4217', () => {
    const result = validateSupplyInput({
      productId: 'p1',
      qty: 5,
      unitCostMinor: 500,
      currency: 'XXX',
      supplier: 'G',
    });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.field).toBe('devise');
  });
});
