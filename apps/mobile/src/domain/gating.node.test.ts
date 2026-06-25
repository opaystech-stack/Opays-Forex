/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 22 : Limites de magasins par palier (gating)
 * (tâche 11.2).
 *
 * **Validates: Requirements 7.5, 9.1, 9.3**
 *
 * Feature: mobile-expo-rewrite, Property 22: Pour tout palier { Free, Pro, Enterprise } et tout
 * nombre courant de magasins, `canAddStore` renvoie vrai si et seulement si le nombre courant est
 * strictement inférieur à la limite du palier (Free = 1, Pro = 5, Enterprise = ∞).
 *
 * Le test exerce la fonction pure `canAddStore` du moteur de gating (`domain/gating.ts`).
 * L'oracle de référence est l'inégalité stricte `currentCount < maxStores(tier)`, évaluée pour un
 * nombre de magasins entier ≥ 0 (domaine réaliste d'un compteur de magasins). Le générateur
 * combine des compteurs arbitraires et des valeurs « frontière » (limite − 1, limite, limite + 1)
 * pour chaque palier, afin de démontrer l'équivalence (« si et seulement si ») de part et d'autre
 * de la limite, y compris pour Enterprise (limite infinie : toujours autorisé).
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { canAddStore, maxStores, type Tier } from './gating';

/** Les trois paliers d'abonnement reconnus. */
const TIERS: readonly Tier[] = ['free', 'pro', 'enterprise'];

/** Nombre minimal d'itérations exigé pour une propriété (≥ 100). */
const NUM_RUNS = 300;

/**
 * Générateur de compteurs de magasins (entiers ≥ 0), enrichi de valeurs « frontière » autour des
 * limites finies des paliers Free (1) et Pro (5) pour exercer précisément l'inégalité stricte.
 */
const storeCount = fc.oneof(
  { weight: 3, arbitrary: fc.nat({ max: 1_000 }) },
  { weight: 2, arbitrary: fc.constantFrom(0, 1, 2, 4, 5, 6) },
);

describe('Property 22 — Limites de magasins par palier (canAddStore, Req. 7.5, 9.1, 9.3)', () => {
  it('autorise l\'ajout SI ET SEULEMENT SI le compteur courant est strictement < à la limite du palier', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TIERS), storeCount, (tier, currentCount) => {
        // Oracle : équivalence stricte avec « currentCount < limite du palier ».
        expect(canAddStore(tier, currentCount)).toBe(currentCount < maxStores(tier));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
