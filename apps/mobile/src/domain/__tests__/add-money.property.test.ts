/**
 * Test basé sur les propriétés — addition monétaire (`addMoney`).
 *
 * Tâche 3.3 — Property 59 : Rejet de l'addition inter-devises.
 * Ce fichier n'implémente QUE cette propriété de conception numérotée.
 *
 * Validates: Requirements 22.5
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';
import { addMoney, type Money } from '../money';

/**
 * Nombre minimal d'itérations imposé par la stratégie de test (design.md).
 */
const NUM_RUNS = 100;

/**
 * Sous-ensemble de codes devises ISO 4217 reconnus, suffisant pour générer des
 * couples de devises identiques ou distinctes.
 */
const CURRENCIES = ['CDF', 'USD', 'EUR', 'XAF', 'ZAR', 'GBP'] as const;

/** Générateur d'un montant valide en unités mineures entières [1, 999 999 999 999]. */
const arbAmountMinor = fc.integer({ min: 1, max: 999_999_999_999 });

/** Générateur d'un code devise ISO 4217 reconnu. */
const arbCurrency = fc.constantFrom(...CURRENCIES);

// Feature: mobile-expo-rewrite, Property 59: Rejet de l'addition inter-devises
describe('Property 59 : Rejet de l’addition inter-devises', () => {
  it('rejette les devises différentes (sources inchangées) et additionne les devises identiques en unités mineures entières', () => {
    fc.assert(
      fc.property(
        arbAmountMinor,
        arbCurrency,
        arbAmountMinor,
        arbCurrency,
        (amountA, currencyA, amountB, currencyB) => {
          const a: Money = { amountMinor: amountA, currency: currencyA };
          const b: Money = { amountMinor: amountB, currency: currencyB };
          // Copies de référence pour vérifier l'absence de mutation des sources.
          const aSnapshot: Money = { ...a };
          const bSnapshot: Money = { ...b };

          if (currencyA !== currencyB) {
            // Devises différentes → l'opération est rejetée par une erreur
            // signalant explicitement l'interdiction de l'addition inter-devises.
            let thrown: unknown;
            expect(() => {
              try {
                addMoney(a, b);
              } catch (e) {
                thrown = e;
                throw e;
              }
            }).toThrow(Error);
            expect(String((thrown as Error).message)).toContain('inter-devises');
          } else {
            // Même devise → l'addition réussit, reste en unités mineures entières
            // et conserve la devise commune.
            const sum = addMoney(a, b);
            expect(Number.isInteger(sum.amountMinor)).toBe(true);
            expect(sum.amountMinor).toBe(amountA + amountB);
            expect(sum.currency).toBe(currencyA);
          }

          // Dans tous les cas, les montants sources demeurent inchangés.
          expect(a).toEqual(aSnapshot);
          expect(b).toEqual(bSnapshot);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
