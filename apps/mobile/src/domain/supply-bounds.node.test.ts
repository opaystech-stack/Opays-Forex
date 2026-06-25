/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 36 : Bornes de quantité et de coût
 * d'approvisionnement (tâche 23.3).
 *
 * Feature: mobile-expo-rewrite, Property 36: Bornes de quantité et de coût d'approvisionnement :
 * pour toute saisie d'approvisionnement, elle est acceptée si et seulement si la quantité est un
 * entier dans 1..999 999 et le coût unitaire un entier en unités mineures dans 1..99 999 999 999 ;
 * sinon elle est rejetée sans modification de stock ni entrée File_Sync.
 *
 * **Validates: Requirements 13.4, 13.6**
 *
 * Logique pure du domaine (`validateSupplyInput`, src/domain/supply.ts) — aucune I/O. Le rejet
 * étant rendu par un résultat `{ valid: false }` (la couche Data ne touche alors ni le stock ni la
 * File_Sync), la pureté de la fonction garantit l'absence d'effet de bord. Le test tourne dans le
 * projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test pour cette propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  SUPPLY_MAX_QTY,
  SUPPLY_MAX_UNIT_COST_MINOR,
  SUPPLY_MIN_QTY,
  SUPPLY_MIN_UNIT_COST_MINOR,
  validateSupplyInput,
} from './supply';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/**
 * Restitution **indépendante** des bornes de la Property 36 (sans réutiliser les prédicats de
 * l'implémentation), pour servir d'oracle de la caractérisation « si et seulement si ».
 */
function expectedAccepted(qty: number, unitCostMinor: number): boolean {
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= 999_999;
  const costOk =
    Number.isInteger(unitCostMinor) && unitCostMinor >= 1 && unitCostMinor <= 99_999_999_999;
  return qtyOk && costOk;
}

/**
 * Génère un nombre « bruité » autour d'une borne : mélange d'entiers in/hors bornes, de flottants
 * non entiers, et des valeurs charnières exactes (0, min, max, max+1) afin d'exercer chaque côté
 * de l'intervalle d'acceptation.
 */
function noisyNumberArb(max: number): fc.Arbitrary<number> {
  return fc.oneof(
    fc.integer({ min: -5, max: max + 5 }),
    fc.double({ min: -2, max: max + 5, noNaN: true, noDefaultInfinity: true }),
    fc.constantFrom(0, 1, -1, max, max + 1),
  );
}

describe('Property 36 — Bornes de quantité et de coût d’approvisionnement (Req. 13.4, 13.6)', () => {
  // Feature: mobile-expo-rewrite, Property 36: Bornes de quantité et de coût d'approvisionnement
  it('accepte une saisie si et seulement si quantité ∈ 1..999 999 ET coût unitaire ∈ 1..99 999 999 999', () => {
    fc.assert(
      fc.property(
        noisyNumberArb(SUPPLY_MAX_QTY),
        noisyNumberArb(SUPPLY_MAX_UNIT_COST_MINOR),
        (qty, unitCostMinor) => {
          // Origine, article et devise toujours valides : seules la quantité et le coût
          // unitaire déterminent l'acceptation, isolant la Property 36.
          const result = validateSupplyInput({
            productId: 'p1',
            currency: 'CDF',
            supplier: 'Grossiste',
            qty,
            unitCostMinor,
          });

          const accepted = expectedAccepted(qty, unitCostMinor);

          // « si et seulement si » : l'acceptation coïncide exactement avec les bornes.
          expect(result.valid).toBe(accepted);

          if (result.valid) {
            // Saisie normalisée fidèle aux bornes : entiers conservés tels quels.
            expect(result.value.qty).toBe(qty);
            expect(result.value.unitCostMinor).toBe(unitCostMinor);
          } else {
            // Rejet : le champ fautif est nommé en français (Req. 13.6) et porte sur l'une des
            // deux bornes de la Property 36. Aucun « value » → la couche Data ne modifiera ni le
            // stock ni la File_Sync.
            expect(result.field === 'quantité' || result.field === 'coût unitaire').toBe(true);
            expect(result.message.length).toBeGreaterThan(0);
            expect('value' in result).toBe(false);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: mobile-expo-rewrite, Property 36: Bornes de quantité et de coût d'approvisionnement
  it('accepte exactement les quatre coins de l’intervalle (bornes min/max combinées)', () => {
    for (const qty of [SUPPLY_MIN_QTY, SUPPLY_MAX_QTY]) {
      for (const unitCostMinor of [SUPPLY_MIN_UNIT_COST_MINOR, SUPPLY_MAX_UNIT_COST_MINOR]) {
        const result = validateSupplyInput({
          productId: 'p1',
          currency: 'CDF',
          supplier: 'Grossiste',
          qty,
          unitCostMinor,
        });
        expect(result.valid).toBe(true);
      }
    }
  });
});
