/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 34 : Catégorie unique de dépense (tâche 22.2).
 *
 * Feature: mobile-expo-rewrite, Property 34: Catégorie unique de dépense : pour toute dépense
 * enregistrée, elle est associée à exactement une catégorie ; lorsqu'aucune catégorie n'est
 * sélectionnée, la catégorie par défaut « Non catégorisé » est appliquée.
 *
 * **Validates: Requirements 12.7**
 *
 * Logique pure du domaine (`resolveExpenseCategoryId`, src/domain/expense.ts) — aucune I/O. Le
 * test tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment
 * node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { DEFAULT_EXPENSE_CATEGORY_ID, resolveExpenseCategoryId } from './expense';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Catégorie sélectionnée par l'utilisateur : chaîne contenant au moins un caractère non blanc
 * (après suppression des espaces de bordure). Garantit que `trim()` produit une valeur non vide,
 * c.-à-d. une catégorie réellement choisie.
 */
const selectedCategoryArb: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter((s) => s.trim().length > 0);

/**
 * Saisie « sans sélection » : absence de valeur (`undefined`/`null`) ou chaîne entièrement
 * blanche. Tous ces cas doivent déclencher la catégorie par défaut « Non catégorisé ».
 */
const unselectedCategoryArb: fc.Arbitrary<string | null | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.constant(''),
  // Chaînes composées uniquement d'espaces/tabulations/sauts de ligne.
  fc
    .array(fc.constantFrom(' ', '\t', '\n', '\r'), { minLength: 0, maxLength: 8 })
    .map((chars) => chars.join('')),
);

describe('Property 34 — Catégorie unique de dépense (Req. 12.7)', () => {
  // Feature: mobile-expo-rewrite, Property 34: Catégorie unique de dépense
  it('associe exactement une catégorie : la sélection si présente, sinon « Non catégorisé »', () => {
    fc.assert(
      fc.property(
        fc.oneof(selectedCategoryArb, unselectedCategoryArb),
        (rawCategoryId) => {
          const resolved = resolveExpenseCategoryId(rawCategoryId);

          // Exactement une catégorie : toujours une unique chaîne non vide (jamais d'absence,
          // jamais une collection, jamais une valeur blanche).
          expect(typeof resolved).toBe('string');
          expect(resolved.length).toBeGreaterThan(0);
          expect(resolved.trim()).toBe(resolved);

          const hasSelection =
            typeof rawCategoryId === 'string' && rawCategoryId.trim().length > 0;

          if (hasSelection) {
            // Une catégorie sélectionnée est conservée (normalisée par trim).
            expect(resolved).toBe(rawCategoryId.trim());
          } else {
            // Aucune sélection → la catégorie par défaut « Non catégorisé » est appliquée.
            expect(resolved).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
