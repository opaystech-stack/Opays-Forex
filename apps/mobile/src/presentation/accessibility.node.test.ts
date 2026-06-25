/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 53 : Dimensions des cibles tactiles (tâche 19.6).
 *
 * Feature: mobile-expo-rewrite, Property 53: Dimensions des cibles tactiles : pour tout élément
 * interactif, sa Cible_Tactile déclarée mesure au moins 48 dp × 48 dp avec un espacement ≥ 8 dp
 * entre cibles adjacentes ; le Bouton_Micro mesure au moins 96 dp × 96 dp.
 *
 * **Validates: Requirements 18.6, 18.7**
 *
 * Logique pure d'accessibilité (`touchTargetStyle`, `micTouchTargetStyle`, `adjacentTouchSpacing`,
 * src/presentation/accessibility.ts) — aucune I/O ni dépendance React Native. Le test tourne dans
 * le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  touchTargetStyle,
  micTouchTargetStyle,
  adjacentTouchSpacing,
  MIN_TOUCH_TARGET,
  MIN_TOUCH_SPACING,
  MIC_TOUCH_TARGET,
} from './accessibility';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Génère une taille demandée arbitraire (dp), couvrant tout le domaine d'entrée plausible :
 * tailles négatives/nulles, sous le minimum, à la limite, et bien au-delà, valeurs entières et
 * fractionnaires. La propriété doit tenir quelle que soit la taille réclamée.
 */
const requestedSizeArb: fc.Arbitrary<number> = fc.double({
  min: -1000,
  max: 100_000,
  noNaN: true,
});

describe('Property 53 : Dimensions des cibles tactiles (Req. 18.6, 18.7)', () => {
  it('clampe toute taille demandée au-dessus des minimums (Cible_Tactile ≥ 48, micro ≥ 96, espacement ≥ 8)', () => {
    fc.assert(
      fc.property(requestedSizeArb, (size) => {
        // Cible_Tactile standard : au moins 48 dp × 48 dp, quelle que soit la taille demandée.
        const target = touchTargetStyle(size);
        expect(target.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
        expect(target.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);

        // Bouton_Micro : au moins 96 dp × 96 dp, quelle que soit la taille demandée.
        const mic = micTouchTargetStyle(size);
        expect(mic.width).toBeGreaterThanOrEqual(MIC_TOUCH_TARGET);
        expect(mic.height).toBeGreaterThanOrEqual(MIC_TOUCH_TARGET);
        // Rendu circulaire : rayon = moitié du côté.
        expect(mic.borderRadius).toBeCloseTo(mic.width / 2);

        // Espacement entre cibles adjacentes : au moins 8 dp.
        expect(adjacentTouchSpacing()).toBeGreaterThanOrEqual(MIN_TOUCH_SPACING);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
