/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 35 : Origine d'approvisionnement mutuellement
 * exclusive (tâche 23.2).
 *
 * Feature: mobile-expo-rewrite, Property 35: Origine d'approvisionnement mutuellement exclusive :
 * pour toute saisie d'approvisionnement, elle est acceptée si et seulement si exactement un des
 * deux champs Pays_Import / Fournisseur est renseigné (ou-exclusif) ; tout autre cas est rejeté
 * sans modification de stock ni entrée File_Sync.
 *
 * **Validates: Requirements 13.1, 13.2, 13.3, 13.6**
 *
 * Logique pure du domaine (`validateSupplyInput`, src/domain/supply.ts) — aucune I/O. Étant
 * pure, la fonction ne touche jamais au stock ni à la File_Sync : un rejet (`valid: false`)
 * garantit donc l'absence de toute modification (Req. 13.6), et la couche Data ne persiste rien.
 * Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment
 * node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  validateSupplyInput,
  SUPPLY_MIN_QTY,
  SUPPLY_MAX_QTY,
  SUPPLY_MIN_UNIT_COST_MINOR,
  SUPPLY_MAX_UNIT_COST_MINOR,
  type SupplyDraft,
} from './supply';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Codes ISO 4217 connus de l'app, garantissant une devise toujours valide. */
const CURRENCY_ARB = fc.constantFrom('CDF', 'USD', 'EUR', 'XAF', 'CNY');

/**
 * Génère la valeur d'un champ d'origine (Pays_Import OU Fournisseur) accompagnée de son flag
 * de présence métier : un champ est « renseigné » si et seulement si, après trim, il reste au
 * moins un caractère. On couvre donc explicitement les formes « absentes » (null/undefined),
 * « blanches » (espaces seuls) et « renseignées » afin d'exercer toute la frontière du ou-exclusif.
 */
const originField: fc.Arbitrary<{ value: string | null | undefined; present: boolean }> = fc.oneof(
  // Absent — non renseigné.
  fc.constantFrom<string | null | undefined>(null, undefined, '').map((value) => ({
    value,
    present: false,
  })),
  // Blanc (espaces/tabulations seuls) — considéré comme non renseigné après trim.
  fc
    .stringMatching(/^[ \t]+$/)
    .map((value) => ({ value, present: false })),
  // Renseigné — au moins un caractère non blanc après trim.
  fc
    .string({ minLength: 1, maxLength: 24 })
    .filter((s) => s.trim().length > 0)
    .map((value) => ({ value, present: true })),
);

describe("Property 35 — Origine d'approvisionnement mutuellement exclusive (Req. 13.1, 13.2, 13.3, 13.6)", () => {
  // Feature: mobile-expo-rewrite, Property 35: Origine d'approvisionnement mutuellement exclusive
  it("accepte une saisie si et seulement si exactement un des champs Pays_Import / Fournisseur est renseigné", () => {
    fc.assert(
      fc.property(
        // Champs hors origine maintenus systématiquement valides : seul l'ou-exclusif de
        // l'origine décide alors de l'acceptation ou du rejet.
        fc.uuid(),
        fc.integer({ min: SUPPLY_MIN_QTY, max: SUPPLY_MAX_QTY }),
        fc.integer({ min: SUPPLY_MIN_UNIT_COST_MINOR, max: SUPPLY_MAX_UNIT_COST_MINOR }),
        CURRENCY_ARB,
        originField,
        originField,
        (productId, qty, unitCostMinor, currency, importCountry, supplier) => {
          const draft: SupplyDraft = {
            productId,
            qty,
            unitCostMinor,
            currency,
            importCountry: importCountry.value,
            supplier: supplier.value,
          };

          const result = validateSupplyInput(draft);

          // Ou-exclusif : exactement un des deux champs renseigné.
          const exactlyOne = importCountry.present !== supplier.present;

          // « si et seulement si » : l'acceptation équivaut strictement au ou-exclusif.
          expect(result.valid).toBe(exactlyOne);

          if (exactlyOne) {
            // Origine normalisée en union discriminée cohérente avec le champ renseigné.
            if (!result.valid) throw new Error('attendu: valide');
            if (importCountry.present) {
              expect(result.value.origin.type).toBe('import');
            } else {
              expect(result.value.origin.type).toBe('local');
            }
          } else {
            // Tout autre cas (aucune origine, ou les deux) : rejet nommant le champ « origine »
            // (Req. 13.6). Étant pur, le rejet n'altère ni le stock ni la File_Sync.
            if (result.valid) throw new Error('attendu: rejet');
            expect(result.field).toBe('origine');
            expect(result.message.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
