/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 43 : Suggestions de correction sous le seuil de
 * confiance (tâche 24.9).
 *
 * Feature: mobile-expo-rewrite, Property 43: Suggestions de correction sous le seuil de confiance :
 * pour tout champ dont la confiance de reconnaissance est inférieure au seuil (par défaut 0,7), le
 * système propose entre 1 et 5 suggestions de correction, classées par proximité décroissante.
 *
 * **Validates: Requirements 15.5**
 *
 * Logique pure du domaine (`suggestFieldCorrections`, src/domain/nlu.ts) — aucune I/O. Dès qu'au
 * moins une candidate exploitable existe, la fonction renvoie de 1 à 5 suggestions classées par
 * proximité décroissante (départage alphabétique déterministe en cas d'égalité), dédupliquées et
 * issues des seules candidates fournies. En l'absence de candidate exploitable, la liste est vide.
 * Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment
 * node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test pour cette propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  MAX_CORRECTION_SUGGESTIONS,
  MIN_CORRECTION_SUGGESTIONS,
  proximityScore,
  suggestFieldCorrections,
} from './nlu';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Tolérance de comparaison des scores de proximité (flottants). */
const EPS = 1e-12;

/** Mots courts sur un petit alphabet → favorise quasi-doublons, ex æquo et voisins proches. */
const wordArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom('a', 'b', 'c', 's', 'x', 'e', 'u', 'r', 'o', 'n'), {
    minLength: 1,
    maxLength: 6,
  })
  .map((cs) => cs.join(''));

/** Candidate : mot exploitable, ou bruit non exploitable (vide / blancs) à éliminer. */
const candidateArb: fc.Arbitrary<string> = fc.oneof(wordArb, fc.constantFrom('', '   '));

/**
 * Oracle **indépendant** des candidates « exploitables » (non vides après trim, dédupliquées),
 * dans l'ordre d'apparition — sans réutiliser la logique d'ordonnancement de l'implémentation.
 */
function exploitableCandidates(candidates: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/** Borne attendue du nombre de suggestions (max ramené dans [1,5], défaut 5). */
function expectedMax(max: number | undefined): number {
  const raw = max === undefined ? MAX_CORRECTION_SUGGESTIONS : Math.trunc(max);
  if (!Number.isFinite(raw)) {
    return MIN_CORRECTION_SUGGESTIONS;
  }
  return Math.min(MAX_CORRECTION_SUGGESTIONS, Math.max(MIN_CORRECTION_SUGGESTIONS, raw));
}

describe('Property 43 — Suggestions de correction sous le seuil de confiance (Req. 15.5)', () => {
  // Feature: mobile-expo-rewrite, Property 43: Suggestions de correction sous le seuil de confiance
  it('propose 1 à 5 suggestions classées par proximité décroissante pour toute valeur à corriger', () => {
    fc.assert(
      fc.property(
        wordArb,
        fc.array(candidateArb, { minLength: 0, maxLength: 12 }),
        fc.option(fc.integer({ min: -3, max: 9 }), { nil: undefined }),
        (rawValue, candidates, max) => {
          const options = max === undefined ? {} : { max };
          const suggestions = suggestFieldCorrections(rawValue, candidates, options);

          const exploitable = exploitableCandidates(candidates);

          // Sans candidate exploitable, aucune suggestion possible : liste vide.
          if (exploitable.length === 0) {
            expect(suggestions).toEqual([]);
            return;
          }

          const limit = expectedMax(max);
          const expectedCount = Math.min(exploitable.length, limit);

          // Le nombre de suggestions est exactement min(candidates exploitables, borne) et reste
          // dans l'intervalle imposé [1,5].
          expect(suggestions).toHaveLength(expectedCount);
          expect(suggestions.length).toBeGreaterThanOrEqual(MIN_CORRECTION_SUGGESTIONS);
          expect(suggestions.length).toBeLessThanOrEqual(MAX_CORRECTION_SUGGESTIONS);

          // Suggestions dédupliquées et issues uniquement des candidates exploitables.
          expect(new Set(suggestions).size).toBe(suggestions.length);
          for (const suggestion of suggestions) {
            expect(exploitable).toContain(suggestion);
          }

          // Classement par proximité décroissante (départage alphabétique sur ex æquo).
          for (let i = 1; i < suggestions.length; i += 1) {
            const previous = suggestions[i - 1] as string;
            const current = suggestions[i] as string;
            const scorePrev = proximityScore(rawValue, previous);
            const scoreCur = proximityScore(rawValue, current);
            expect(scorePrev).toBeGreaterThanOrEqual(scoreCur - EPS);
            if (Math.abs(scorePrev - scoreCur) <= EPS) {
              expect(previous.localeCompare(current)).toBeLessThanOrEqual(0);
            }
          }

          // Optimalité top-N : aucune candidate exclue ne devance une suggestion retenue. Toute
          // candidate écartée a un score ≤ au score minimal retenu (à égalité, elle est départagée
          // après la dernière retenue par ordre alphabétique).
          const selected = new Set(suggestions);
          const lastSelected = suggestions[suggestions.length - 1] as string;
          const lastScore = proximityScore(rawValue, lastSelected);
          for (const candidate of exploitable) {
            if (selected.has(candidate)) {
              continue;
            }
            const score = proximityScore(rawValue, candidate);
            expect(score).toBeLessThanOrEqual(lastScore + EPS);
            if (Math.abs(score - lastScore) <= EPS) {
              expect(lastSelected.localeCompare(candidate)).toBeLessThanOrEqual(0);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
