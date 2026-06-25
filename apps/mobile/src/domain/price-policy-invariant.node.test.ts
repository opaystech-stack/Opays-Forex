/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 28 : Invariant du triplet de prix (tâche 21.3).
 *
 * Feature: mobile-expo-rewrite, Property 28: Invariant du triplet de prix : pour tout article,
 * l'enregistrement de ses prix est accepté si et seulement si Prix_Revient ≤ Prix_Plancher ≤
 * Prix_Initial (en unités mineures entières) ; sinon il est rejeté.
 *
 * **Validates: Requirements 11.1**
 *
 * Logique pure du domaine (`isValidPriceTriplet` / `validatePriceTriplet`, src/domain/price-policy.ts)
 * — aucune I/O. Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` +
 * `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  isValidPriceTriplet,
  validatePriceTriplet,
  type PriceTriplet,
} from './price-policy';
import { MIN_AMOUNT_MINOR, MAX_AMOUNT_MINOR } from './money';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Montant arbitraire valide en unités mineures entières (bornes du domaine Money). */
const amountArb: fc.Arbitrary<number> = fc.integer({
  min: MIN_AMOUNT_MINOR,
  max: MAX_AMOUNT_MINOR,
});

/** Code devise ISO 4217 valide (sous-ensemble des codes connus du domaine). */
const currencyArb: fc.Arbitrary<string> = fc.constantFrom('CDF', 'USD', 'EUR');

/**
 * Triplet de prix à montants/devise valides mais à **ordre arbitraire** : le seul
 * critère d'acceptation testé ici est donc l'invariant `cost ≤ floor ≤ initial`.
 *
 * Mélange volontaire d'ordres aléatoires (souvent rejetés) et d'ordres triés
 * (toujours acceptés) pour bien couvrir les deux branches du « si et seulement si ».
 */
const tripletArb: fc.Arbitrary<PriceTriplet> = fc
  .tuple(amountArb, amountArb, amountArb, currencyArb, fc.boolean())
  .map(([a, b, c, currency, sorted]) => {
    if (!sorted) {
      return { costMinor: a, floorMinor: b, initialMinor: c, currency };
    }
    // Tri explicite (min / médiane / max) sans accès indexé, pour un triplet
    // garanti conforme à l'invariant cost ≤ floor ≤ initial.
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    return { costMinor: lo, floorMinor: mid, initialMinor: hi, currency };
  });

describe('Property 28 — Invariant du triplet de prix (Req. 11.1)', () => {
  // Feature: mobile-expo-rewrite, Property 28: Invariant du triplet de prix
  it('accepte un triplet (montants/devise valides) si et seulement si cost ≤ floor ≤ initial', () => {
    fc.assert(
      fc.property(tripletArb, (p) => {
        const respectsInvariant =
          p.costMinor <= p.floorMinor && p.floorMinor <= p.initialMinor;

        // isValidPriceTriplet : booléen « accepté » strictement équivalent à l'invariant
        // (les montants et la devise étant valides par construction du générateur).
        expect(isValidPriceTriplet(p)).toBe(respectsInvariant);

        // validatePriceTriplet : résultat structuré cohérent avec le booléen.
        const validation = validatePriceTriplet(p);
        expect(validation.valid).toBe(respectsInvariant);

        if (respectsInvariant) {
          // Accepté : le triplet est renvoyé tel quel (aucune mutation des montants).
          expect(validation).toEqual({ valid: true, triplet: p });
        } else {
          // Rejeté : la seule cause possible ici est la violation d'invariant
          // (montants/devise valides), et un message FR non vide est fourni.
          expect(validation.valid).toBe(false);
          if (!validation.valid) {
            expect(validation.errors).toContain('invariant_violated');
            expect(validation.message.length).toBeGreaterThan(0);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
