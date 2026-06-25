/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 31 : Contrôle du prix négocié vs
 * Prix_Plancher (tâche 21.6).
 *
 * Feature: mobile-expo-rewrite, Property 31: Contrôle du prix négocié vs Prix_Plancher : pour tout
 * article et tout prix saisi, `checkNegotiatedPrice` renvoie `blocked_below_floor` si et seulement
 * si le prix saisi est strictement inférieur au Prix_Plancher ; sinon il renvoie `allowed`
 * (validation autorisée sans Demande_Autorisation_Reduction).
 *
 * **Validates: Requirements 11.4, 11.5**
 *
 * Logique purement domaine (`checkNegotiatedPrice`, src/domain/price-policy.ts) — aucune I/O.
 * Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` +
 * `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { MAX_AMOUNT_MINOR, MIN_AMOUNT_MINOR } from './money';
import { type PriceTriplet, checkNegotiatedPrice } from './price-policy';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Génère un triplet de prix valide respectant l'invariant métier
 * `cost ≤ floor ≤ initial` (Req. 11.1), borné par [1, MAX_AMOUNT_MINOR].
 *
 * Le Prix_Plancher (`floorMinor`) est tiré dans tout l'intervalle des montants
 * valides afin d'explorer les bornes basse et haute du contrôle de prix.
 */
const tripletArb: fc.Arbitrary<PriceTriplet> = fc
  .tuple(
    fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
    fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
    fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
    fc.constantFrom('CDF', 'USD', 'EUR'),
  )
  .map(([a, b, c, currency]) => {
    // Tri sans accès indexé (compatible noUncheckedIndexedAccess) :
    // cost = min, initial = max, floor = la valeur médiane restante.
    const costMinor = Math.min(a, b, c);
    const initialMinor = Math.max(a, b, c);
    const floorMinor = a + b + c - costMinor - initialMinor;
    return { costMinor, floorMinor, initialMinor, currency };
  });

/**
 * Prix saisi arbitraire. On autorise une plage volontairement plus large que
 * les montants valides (jusqu'à 0 et au-delà du plafond) afin d'éprouver le
 * contrôle des deux côtés du Prix_Plancher, y compris au point d'égalité.
 */
const enteredArb: fc.Arbitrary<number> = fc.integer({
  min: 0,
  max: MAX_AMOUNT_MINOR + 1,
});

describe('Property 31 — Contrôle du prix négocié vs Prix_Plancher (Req. 11.4, 11.5)', () => {
  // Feature: mobile-expo-rewrite, Property 31: Contrôle du prix négocié vs Prix_Plancher
  it('renvoie blocked_below_floor ssi le prix saisi est strictement sous le Prix_Plancher, allowed sinon', () => {
    fc.assert(
      fc.property(tripletArb, enteredArb, (triplet, enteredMinor) => {
        const result = checkNegotiatedPrice(triplet, enteredMinor);

        // Bi-conditionnel exact : blocage ⇔ prix < Prix_Plancher.
        const expected =
          enteredMinor < triplet.floorMinor ? 'blocked_below_floor' : 'allowed';
        expect(result).toBe(expected);

        // Renforcement explicite des deux sens du « si et seulement si ».
        if (enteredMinor < triplet.floorMinor) {
          expect(result).toBe('blocked_below_floor');
        } else {
          // Prix ≥ Prix_Plancher : validation autorisée sans dérogation.
          expect(result).toBe('allowed');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
