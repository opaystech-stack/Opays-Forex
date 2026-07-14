/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 56 : Validation du nom de client (tâche 15.2).
 *
 * Feature: mobile-expo-rewrite, Property 56: Validation du nom de client : pour toute chaîne de
 * nom, la fiche client est acceptée si et seulement si le nom est non vide et de longueur ≤ 100
 * caractères ; sinon elle est rejetée, les données saisies conservées, et un message indique le
 * champ invalide.
 *
 * **Validates: Requirements 21.1, 21.2**
 *
 * Logique pure du domaine (`validateCustomerInput`, src/domain/customer.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  validateCustomerInput,
  CUSTOMER_NAME_MAX_LENGTH,
  type CustomerDraft,
} from './customer';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Génère un nom arbitraire couvrant l'espace pertinent : chaînes vides, espaces de bordure,
 * noms valides (1..100 caractères après trim) et noms trop longs (> 100 caractères).
 */
const nameArb: fc.Arbitrary<string> = fc.oneof(
  // Chaînes totalement libres (peuvent être vides, blanches, valides ou très longues).
  fc.string(),
  // Chaînes avec espaces de bordure pour vérifier la mesure après trim.
  fc.string().map((s) => `   ${s}   `),
  // Noms ciblant les bords : longueur 0, 1, 100 et 101 caractères « non-espace ».
  fc
    .integer({ min: 0, max: CUSTOMER_NAME_MAX_LENGTH + 1 })
    .map((n) => 'a'.repeat(n)),
);

describe('Property 56 — Validation du nom de client (Req. 21.1, 21.2)', () => {
  // Feature: mobile-expo-rewrite, Property 56: Validation du nom de client
  it('accepte un nom ssi non vide et ≤ 100 caractères (après trim) ; sinon rejette en nommant le champ', () => {
    fc.assert(
      fc.property(nameArb, (rawName) => {
        const draft: CustomerDraft = { name: rawName };
        const trimmed = rawName.trim();
        const expectedValid =
          trimmed.length > 0 && trimmed.length <= CUSTOMER_NAME_MAX_LENGTH;

        const result = validateCustomerInput(draft);

        // L'acceptation est exactement équivalente au prédicat « non vide et borné ».
        expect(result.valid).toBe(expectedValid);

        if (result.valid) {
          // Nom normalisé (trim appliqué), conforme aux bornes.
          expect(result.value.name).toBe(trimmed);
          expect(result.value.name.length).toBeGreaterThan(0);
          expect(result.value.name.length).toBeLessThanOrEqual(
            CUSTOMER_NAME_MAX_LENGTH,
          );
        } else {
          // Rejet : le champ fautif est nommé et un message non vide est fourni (FR).
          expect(result.field).toBe('nom');
          expect(typeof result.message).toBe('string');
          expect(result.message.length).toBeGreaterThan(0);
          expect(result.message).toContain('nom');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
