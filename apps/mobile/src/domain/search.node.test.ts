/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — validation de requête de recherche
 * (`domain/search.ts`). Une propriété, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { validateSearchQuery } from './search';

/** Caractères blancs typiques (espace, tabulation, retours, espaces insécables). */
const WHITESPACE = [' ', '\t', '\n', '\r', '\u00A0', '\u202F'];

/** Chaîne composée uniquement de blancs (éventuellement vide) → attendu : invalide. */
const whitespaceOnly: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...WHITESPACE), { maxLength: 8 })
  .map((parts) => parts.join(''));

/** Chaîne contenant au moins un caractère non blanc → attendu : valide. */
const nonBlank: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter((s) => s.trim().length > 0);

describe('Coquille_Maps — validation de requête de recherche (search.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 2: Validation de requête de recherche — valid:true avec requête nettoyée ssi au moins un caractère non blanc ; chaîne vide/espaces ⇒ valid:false.
  it('Property 2 — validateSearchQuery valide ssi présence d’un caractère non blanc', () => {
    fc.assert(
      fc.property(fc.oneof(whitespaceOnly, nonBlank), (raw) => {
        const result = validateSearchQuery(raw);
        const trimmed = raw.trim();
        if (trimmed.length === 0) {
          expect(result.valid).toBe(false);
        } else {
          expect(result.valid).toBe(true);
          if (result.valid) {
            // Requête nettoyée (espaces de début/fin supprimés).
            expect(result.query).toBe(trimmed);
            expect(result.query.length).toBeGreaterThan(0);
          }
        }
      }),
      { numRuns: 300 },
    );
  });
});
