/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — conformité d'accessibilité des éléments
 * interactifs de la Coquille_Maps (cible tactile + libellé). Une propriété par
 * test, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  MIN_TOUCH_TARGET,
  MIC_TOUCH_TARGET,
  meetsTouchTarget,
  meetsMicTouchTarget,
  touchTargetStyle,
  micTouchTargetStyle,
} from '../accessibility';
import { SHELL_REGIONS, REGION_META } from './region-ids';
import { ROLES, type Role } from '../../domain/rbac';
import { roleButtonTargetForRole, chipsForRole } from '../../domain/shell';

describe('Coquille_Maps — conformité a11y des éléments interactifs', () => {
  // Feature: mobile-maps-shell-ui, Property 13: Conformité des éléments interactifs — toute Cible_Tactile dérivée des helpers de la coquille mesure ≥ 48 dp (≥ 96 dp pour le micro), et tout libellé d'accessibilité de Region/Chip/Bouton_Role est non vide.
  it('Property 13 — cibles tactiles ≥ 48 dp (micro ≥ 96 dp) et libellés FR non vides', () => {
    fc.assert(
      fc.property(
        // Taille demandée arbitraire (y compris en deçà du minimum, qui doit être relevée).
        fc.integer({ min: -10, max: 400 }),
        fc.constantFrom<Role>(...ROLES),
        (requestedSize, role) => {
          // Cible_Tactile standard : toujours ≥ 48 dp dans chaque dimension (Req. 12.3).
          const t = touchTargetStyle(requestedSize);
          expect(t.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
          expect(t.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
          expect(meetsTouchTarget(t.minWidth, t.minHeight)).toBe(true);

          // Bouton_Micro : toujours ≥ 96 dp dans chaque dimension (Req. 12.3 / 9.4).
          const m = micTouchTargetStyle(requestedSize);
          expect(m.width).toBeGreaterThanOrEqual(MIC_TOUCH_TARGET);
          expect(m.height).toBeGreaterThanOrEqual(MIC_TOUCH_TARGET);
          expect(meetsMicTouchTarget(m.width, m.height)).toBe(true);

          // Libellés d'accessibilité FR non vides (Req. 12.5).
          const target = roleButtonTargetForRole(role);
          expect(target.labelFr.trim().length).toBeGreaterThan(0);
          for (const chip of chipsForRole(role)) {
            expect(chip.labelFr.trim().length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 13 (bis) — chaque Region expose un testID stable et un libellé d'accessibilité FR non vide.
  it('Property 13 — chaque Region expose un libellé d’accessibilité FR non vide', () => {
    for (const region of SHELL_REGIONS) {
      const meta = REGION_META[region];
      expect(meta.testID.length).toBeGreaterThan(0);
      expect(meta.accessibilityLabelFr.trim().length).toBeGreaterThan(0);
    }
  });
});
