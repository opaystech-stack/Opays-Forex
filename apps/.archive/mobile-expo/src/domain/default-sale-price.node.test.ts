/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 30 : Prix de vente par défaut (tâche 21.5).
 *
 * Feature: mobile-expo-rewrite, Property 30: Prix de vente par défaut : pour tout article ajouté
 * à une vente sans prix négocié, le prix unitaire appliqué est égal au Prix_Initial de l'article.
 *
 * **Validates: Requirements 11.3**
 *
 * Logique purement domaine (`defaultUnitPriceMinor` / `resolveUnitPriceMinor`,
 * src/domain/price-policy.ts) — aucune I/O. Le test tourne dans le projet Jest « node »
 * (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  type PriceTriplet,
  defaultUnitPriceMinor,
  resolveUnitPriceMinor,
} from './price-policy';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Génère un article arbitraire (triplet de prix valide) respectant l'invariant
 * métier `costMinor ≤ floorMinor ≤ initialMinor` (Req. 11.1), pour représenter
 * fidèlement un article réel ajouté à une vente.
 */
const articleArb: fc.Arbitrary<PriceTriplet> = fc
  .tuple(
    fc.integer({ min: 1, max: 999_999_999_999 }),
    fc.integer({ min: 1, max: 999_999_999_999 }),
    fc.integer({ min: 1, max: 999_999_999_999 }),
  )
  .map(([a, b, c]) => {
    const sorted = [a, b, c].sort((x, y) => x - y);
    return {
      costMinor: sorted[0]!,
      floorMinor: sorted[1]!,
      initialMinor: sorted[2]!,
      currency: 'CDF',
    };
  });

/** « Aucun prix négocié » : absence de valeur sous ses deux formes possibles. */
const noNegotiatedArb = fc.constantFrom<undefined | null>(undefined, null);

describe('Property 30 — Prix de vente par défaut (Req. 11.3)', () => {
  // Feature: mobile-expo-rewrite, Property 30: Prix de vente par défaut
  it("applique le Prix_Initial pour tout article ajouté à une vente sans prix négocié", () => {
    fc.assert(
      fc.property(articleArb, noNegotiatedArb, (article, noNegotiated) => {
        // Le prix par défaut de l'article EST le Prix_Initial.
        expect(defaultUnitPriceMinor(article)).toBe(article.initialMinor);

        // Sans prix négocié (null ou undefined), le prix unitaire appliqué est
        // le Prix_Initial — identique au prix par défaut.
        expect(resolveUnitPriceMinor(article, noNegotiated)).toBe(
          article.initialMinor,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
