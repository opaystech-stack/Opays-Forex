/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 29 : Masquage du Prix_Revient à la vente
 * (tâche 21.4).
 *
 * Feature: mobile-expo-rewrite, Property 29: Masquage du Prix_Revient à la vente : pour tout
 * article, le rendu d'un écran de vente ne contient jamais la valeur de son Prix_Revient
 * (`costMinor` structurellement absent de la sortie de `toSaleView`, et sa valeur absente de
 * toute forme sérialisée).
 *
 * **Validates: Requirements 11.2**
 *
 * Logique pure du domaine (`toSaleView`, src/domain/price-policy.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { toSaleView, type PriceTriplet } from './price-policy';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Bornes des montants en unités mineures (cf. `isValidAmount`). */
const MIN_AMOUNT = 1;
const MAX_AMOUNT = 999_999_999_999;

/**
 * Génère un triplet de prix valide dont les trois montants sont **distincts** et croissants
 * (`costMinor < floorMinor < initialMinor`), respectant l'invariant Req. 11.1. La distinction
 * stricte garantit que la valeur du Prix_Revient ne coïncide avec aucun autre montant : on peut
 * donc vérifier de façon non ambiguë qu'elle n'apparaît pas dans la vue de vente.
 */
const tripletArb: fc.Arbitrary<PriceTriplet> = fc
  .integer({ min: MIN_AMOUNT, max: MAX_AMOUNT - 2 })
  .chain((costMinor) =>
    fc
      .integer({ min: costMinor + 1, max: MAX_AMOUNT - 1 })
      .chain((floorMinor) =>
        fc
          .integer({ min: floorMinor + 1, max: MAX_AMOUNT })
          .chain((initialMinor) =>
            fc.constantFrom('CDF', 'USD', 'EUR').map((currency) => ({
              costMinor,
              floorMinor,
              initialMinor,
              currency,
            })),
          ),
      ),
  );

describe('Property 29 — Masquage du Prix_Revient à la vente (Req. 11.2)', () => {
  // Feature: mobile-expo-rewrite, Property 29: Masquage du Prix_Revient à la vente
  it("n'expose jamais la valeur du Prix_Revient dans la vue de vente, ni structurellement ni en sérialisé", () => {
    fc.assert(
      fc.property(tripletArb, (triplet) => {
        const view = toSaleView(triplet);

        // 1) Absence STRUCTURELLE du champ `costMinor` dans la vue de vente.
        expect(
          Object.prototype.hasOwnProperty.call(view, 'costMinor'),
        ).toBe(false);
        expect(Object.keys(view)).not.toContain('costMinor');

        // La vue n'expose QUE les trois champs autorisés (rien de plus ne peut fuiter).
        expect(Object.keys(view).sort()).toEqual([
          'currency',
          'floorMinor',
          'initialMinor',
        ]);

        // 2) Absence de la VALEUR du Prix_Revient parmi les montants exposés. Comme les trois
        // montants sont distincts, aucun champ de la vue ne peut légitimement valoir le coût.
        expect(Object.values(view)).not.toContain(triplet.costMinor);

        // 3) Absence dans la forme SÉRIALISÉE (JSON) : le champ est absent après aller-retour,
        // et aucune valeur sérialisée n'égale le Prix_Revient.
        const parsed = JSON.parse(JSON.stringify(view)) as Record<
          string,
          unknown
        >;
        expect(parsed.costMinor).toBeUndefined();
        expect(Object.values(parsed)).not.toContain(triplet.costMinor);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
