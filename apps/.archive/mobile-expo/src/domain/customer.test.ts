/**
 * Tests unitaires — validation des fiches clients et solde dû (domaine pur, tâche 15.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 21.1 : nom non vide ≤ 100 caractères.
 *   - 21.2 : rejet d'un nom vide/trop long en nommant le champ invalide (FR).
 *   - 21.3 : solde de crédit dû en unités mineures entières + code devise ISO 4217.
 *
 * Tests d'exemples couvrant les cas nominaux et les bords. Le test de propriété nommé
 * (Property 56) relève de la tâche 15.2 et n'est pas couvert ici.
 */
import { describe, it, expect } from '@jest/globals';

import {
  CUSTOMER_NAME_MAX_LENGTH,
  CUSTOMER_NAME_TOO_LONG_MESSAGE,
  MISSING_CUSTOMER_NAME_MESSAGE,
  MixedCurrencyBalanceError,
  customerBalanceDue,
  formatBalanceDueFr,
  validateCustomerInput,
  type CustomerCreditEntry,
} from './customer';

describe('validateCustomerInput — cas valides (Req. 21.1)', () => {
  it('accepte un nom non vide', () => {
    const result = validateCustomerInput({ name: 'Mama Ngalula' });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.name).toBe('Mama Ngalula');
    }
  });

  it('normalise le nom en supprimant les espaces de bordure', () => {
    const result = validateCustomerInput({ name: '  Kabasele  ' });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.name).toBe('Kabasele');
    }
  });

  it('accepte un nom de longueur maximale (100 caractères)', () => {
    const result = validateCustomerInput({ name: 'a'.repeat(CUSTOMER_NAME_MAX_LENGTH) });
    expect(result.valid).toBe(true);
  });

  it('mesure la longueur après trim (espaces de bordure non comptés)', () => {
    const result = validateCustomerInput({
      name: `  ${'a'.repeat(CUSTOMER_NAME_MAX_LENGTH)}  `,
    });
    expect(result.valid).toBe(true);
  });
});

describe('validateCustomerInput — rejets nommant le champ fautif (Req. 21.2)', () => {
  it('rejette un nom absent en nommant le champ « nom »', () => {
    for (const draft of [{}, { name: undefined }, { name: null }]) {
      const result = validateCustomerInput(draft);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.field).toBe('nom');
        expect(result.message).toBe(MISSING_CUSTOMER_NAME_MESSAGE);
      }
    }
  });

  it('rejette un nom vide ou uniquement des espaces', () => {
    for (const name of ['', '   ', '\t\n']) {
      const result = validateCustomerInput({ name });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.field).toBe('nom');
        expect(result.message).toBe(MISSING_CUSTOMER_NAME_MESSAGE);
      }
    }
  });

  it('rejette un nom de plus de 100 caractères', () => {
    const result = validateCustomerInput({ name: 'a'.repeat(CUSTOMER_NAME_MAX_LENGTH + 1) });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('nom');
      expect(result.message).toBe(CUSTOMER_NAME_TOO_LONG_MESSAGE);
    }
  });
});

describe('customerBalanceDue — solde de crédit dû (Req. 21.3)', () => {
  it('renvoie null quand le client n’a aucun crédit', () => {
    expect(customerBalanceDue([])).toBeNull();
  });

  it('additionne les crédits et soustrait les remboursements (unités mineures)', () => {
    const entries: CustomerCreditEntry[] = [
      { kind: 'credit', amountMinor: 150_000, currency: 'CDF' },
      { kind: 'credit', amountMinor: 50_000, currency: 'CDF' },
      { kind: 'repayment', amountMinor: 30_000, currency: 'CDF' },
    ];
    expect(customerBalanceDue(entries)).toEqual({ amountMinor: 170_000, currency: 'CDF' });
  });

  it('renvoie un solde nul lorsque les remboursements égalent les crédits', () => {
    const entries: CustomerCreditEntry[] = [
      { kind: 'credit', amountMinor: 10_000, currency: 'USD' },
      { kind: 'repayment', amountMinor: 10_000, currency: 'USD' },
    ];
    expect(customerBalanceDue(entries)).toEqual({ amountMinor: 0, currency: 'USD' });
  });

  it('rejette le calcul d’un solde mélangeant plusieurs devises', () => {
    const entries: CustomerCreditEntry[] = [
      { kind: 'credit', amountMinor: 10_000, currency: 'CDF' },
      { kind: 'credit', amountMinor: 5_000, currency: 'USD' },
    ];
    expect(() => customerBalanceDue(entries)).toThrow(MixedCurrencyBalanceError);
  });
});

describe('formatBalanceDueFr — affichage du solde (Req. 21.3)', () => {
  it('affiche le montant en unités mineures suivi du code devise ISO 4217', () => {
    expect(formatBalanceDueFr({ amountMinor: 170_000, currency: 'CDF' })).toBe('170000 CDF');
  });

  it('affiche un message dédié lorsqu’aucun crédit n’est en cours', () => {
    expect(formatBalanceDueFr(null)).toBe('Aucun crédit en cours');
  });
});
