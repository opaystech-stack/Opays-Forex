/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 49 : Politique de reprise OCR (tâche 17.4).
 *
 * Feature: mobile-expo-rewrite, Property 49: Politique de reprise OCR : pour toute entrée
 * File_OCR dont le traitement échoue, jusqu'à 3 nouvelles tentatives sont programmées, espacées
 * d'au moins 30 secondes ; après 3 échecs l'entrée est marquée « en échec » et conservée (jamais
 * supprimée).
 *
 * **Validates: Requirements 17.8, 17.9**
 *
 * Logique pure du domaine (`planOcrRetry`, src/domain/ocr.ts) — aucune I/O. Le test tourne dans
 * le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  planOcrRetry,
  MAX_OCR_ATTEMPTS,
  OCR_RETRY_DELAY_MS,
} from './ocr';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

describe('Property 49 — Politique de reprise OCR (Req. 17.8, 17.9)', () => {
  // Feature: mobile-expo-rewrite, Property 49: Politique de reprise OCR : jusqu'à 3 tentatives
  // espacées d'au moins 30 s, puis échec conservé sans suppression après 3 échecs.
  it('programme ≤ 3 tentatives espacées ≥ 30 s puis marque « en échec » et conserve l’entrée', () => {
    fc.assert(
      fc.property(
        // Tentatives déjà effectuées par une entrée encore en cours de reprise : domaine réaliste
        // 0..(MAX-1) — une entrée ayant déjà subi MAX tentatives est terminale (`failed`) et n'est
        // jamais re-soumise. Les valeurs négatives vérifient la normalisation défensive (max(0,…)).
        fc.integer({ min: -5, max: MAX_OCR_ATTEMPTS - 1 }),
        fc.integer({ min: 0, max: 4_000_000_000_000 }),
        fc.integer({ min: OCR_RETRY_DELAY_MS, max: OCR_RETRY_DELAY_MS + 600_000 }),
        (currentAttempts, now, retryDelayMs) => {
          const outcome = planOcrRetry(currentAttempts, now, retryDelayMs);

          // Le compteur de tentatives est normalisé : ≥ 0 avant incrément, donc ≥ 1 après,
          // et plafonné à MAX_OCR_ATTEMPTS (Req. 17.9 : « jusqu'à 3 tentatives »).
          expect(outcome.attempts).toBeGreaterThanOrEqual(1);
          expect(outcome.attempts).toBeLessThanOrEqual(MAX_OCR_ATTEMPTS);

          if (outcome.status === 'pending') {
            // Tant que la limite n'est pas atteinte, une nouvelle tentative est programmée
            // espacée d'au moins 30 s (Req. 17.8) — l'entrée est conservée (statut non terminal).
            expect(outcome.attempts).toBeLessThan(MAX_OCR_ATTEMPTS);
            expect(outcome.nextAttemptAt).toBeGreaterThanOrEqual(now + OCR_RETRY_DELAY_MS);
            expect(outcome.nextAttemptAt).toBe(now + retryDelayMs);
          } else {
            // Après MAX_OCR_ATTEMPTS échecs : statut « failed », entrée conservée (aucune
            // suppression, aucune planification de tentative supplémentaire) — Req. 17.9.
            expect(outcome.status).toBe('failed');
            expect(outcome.attempts).toBe(MAX_OCR_ATTEMPTS);
            expect(outcome).not.toHaveProperty('nextAttemptAt');
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
