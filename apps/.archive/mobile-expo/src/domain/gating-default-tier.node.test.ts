/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 24 : Palier par défaut Free (tâche 11.4).
 *
 * **Validates: Requirements 9.5**
 *
 * Feature: mobile-expo-rewrite, Property 24: Pour tout état d'abonnement local absent ou expiré,
 * le palier effectif évalué est Free.
 *
 * Req. 9.5 : « IF l'état d'abonnement local est absent ou expiré, THEN THE App_Mobile SHALL
 * appliquer par défaut les restrictions du palier Free. »
 *
 * Oracle de référence indépendant
 * --------------------------------
 * « Absent » = état `null` ou `undefined`. « Expiré » = `expiresAt` non nul et ≤ `now`. Le palier
 * effectif attendu est défini sans importer la logique du module : il vaut Free dès lors que l'état
 * est absent OU expiré (quelle que soit la valeur de `tier`), et vaut `tier` sinon. La valeur
 * 'free' est ancrée littéralement (REFERENCE_DEFAULT_TIER) plutôt que dérivée du module testé.
 *
 * Le moteur de gating pur (`domain/gating.ts`) n'a aucune dépendance native/navigateur : ce test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  effectiveTier,
  type SubscriptionState,
  type Tier,
} from './gating';

/** Nombre minimal d'itérations exigé pour une propriété (≥ 100). */
const NUM_RUNS = 300;

/** Palier appliqué par défaut (oracle littéral, indépendant du module testé). */
const REFERENCE_DEFAULT_TIER: Tier = 'free';

const arbTier = fc.constantFrom<Tier>('free', 'pro', 'enterprise');

/** Instant de référence (epoch ms), entier positif borné mais réaliste. */
const arbNow = fc.integer({ min: 0, max: 4_102_444_800_000 });

describe('Property 24 — Palier par défaut Free (Req. 9.5)', () => {
  it('renvoie Free pour tout état absent (null/undefined) et tout état expiré, et le palier de l’état sinon', () => {
    fc.assert(
      fc.property(arbNow, (now) => {
        // --- Cas « absent » : null et undefined → toujours Free. ---
        expect(effectiveTier(null, now)).toBe(REFERENCE_DEFAULT_TIER);
        expect(effectiveTier(undefined, now)).toBe(REFERENCE_DEFAULT_TIER);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('renvoie Free pour tout état expiré (expiresAt ≤ now), quel que soit le palier persisté', () => {
    fc.assert(
      fc.property(
        arbTier,
        arbNow,
        // Décalage ≥ 0 : expiresAt = now - delta ⇒ expiresAt ≤ now (état expiré).
        fc.integer({ min: 0, max: 4_102_444_800_000 }),
        fc.integer({ min: 0, max: 4_102_444_800_000 }),
        (tier, now, delta, updatedAt) => {
          const expiresAt = now - delta; // ≤ now par construction
          const state: SubscriptionState = { tier, updatedAt, expiresAt };

          // Expiré ⇒ Free, peu importe le palier persisté.
          expect(effectiveTier(state, now)).toBe(REFERENCE_DEFAULT_TIER);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('renvoie le palier persisté pour un état non expiré (sans expiration ou expiresAt > now)', () => {
    fc.assert(
      fc.property(
        arbTier,
        arbNow,
        fc.integer({ min: 0, max: 4_102_444_800_000 }),
        // Soit null (jamais d'expiration), soit un futur strict (expiresAt > now).
        fc.option(fc.integer({ min: 1, max: 4_102_444_800_000 }), { nil: null }),
        (tier, now, updatedAt, futureDelta) => {
          const expiresAt = futureDelta === null ? null : now + futureDelta; // > now
          const state: SubscriptionState = { tier, updatedAt, expiresAt };

          // Non expiré ⇒ on conserve le palier persisté.
          expect(effectiveTier(state, now)).toBe(tier);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
