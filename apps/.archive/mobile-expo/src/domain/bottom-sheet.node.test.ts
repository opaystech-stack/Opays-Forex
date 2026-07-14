/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — résolution du point d'ancrage du
 * Tiroir_Inferieur (`domain/bottom-sheet.ts`). Une propriété, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  resolveSnapPoint,
  SNAP_THRESHOLD_FRACTION,
  type SnapPoint,
} from './bottom-sheet';

const snapArb: fc.Arbitrary<SnapPoint> = fc.constantFrom(
  'minimized',
  'expanded',
);

/** Déplacements de glissement, enrichis de valeurs frontière autour de ±0.25. */
const dragArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.double({ min: -1.5, max: 1.5, noNaN: true }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      -0.5,
      -0.2501,
      -0.25,
      -0.2499,
      0,
      0.2499,
      0.25,
      0.2501,
      0.5,
    ),
  },
);

describe('Coquille_Maps — ancrage du Tiroir_Inferieur (bottom-sheet.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 8: Résolution du point d'ancrage — bascule vers étendu si glissement vers le haut > 25 %, vers minimisé si vers le bas > 25 %, conserve l'ancrage courant si |glissement| ≤ 25 %.
  it('Property 8 — resolveSnapPoint bascule au-delà du seuil de 25 %, conserve sinon', () => {
    fc.assert(
      fc.property(snapArb, dragArb, (current, drag) => {
        const result = resolveSnapPoint(current, drag);
        if (drag > SNAP_THRESHOLD_FRACTION) {
          expect(result).toBe('expanded');
        } else if (drag < -SNAP_THRESHOLD_FRACTION) {
          expect(result).toBe('minimized');
        } else {
          expect(result).toBe(current);
        }
      }),
      { numRuns: 300 },
    );
  });
});
