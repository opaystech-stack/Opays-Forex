/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — ensemble de Region monté par la Coquille_Maps
 * selon le rôle. Une propriété par test, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { ROLES, type Role } from '../../domain/rbac';
import { deriveShellConfig } from '../../domain/shell';
import { SHELL_REGIONS } from './region-ids';
import { mountedRegions } from './shell-regions';

/** Ensemble de rôles arbitraire (0..3), pouvant être vide (rôle indéterminé). */
const rolesArb: fc.Arbitrary<readonly Role[]> = fc.array(
  fc.constantFrom<Role>(...ROLES),
  { maxLength: 3 },
);

const storeCountArb: fc.Arbitrary<number> = fc.nat({ max: 50 });

const EXPECTED = new Set(SHELL_REGIONS);

describe('Coquille_Maps — ensemble de Region par rôle (shell-regions.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 14: Ensemble de régions par rôle — quel que soit le Role_Connecte (résolu ou indéterminé), l'ensemble de Region monté est exactement les six Region de la coquille (montage permanent, aucune Region en plus ni en moins).
  it('Property 14 — l’ensemble monté est exactement les six Region, quel que soit le rôle', () => {
    fc.assert(
      fc.property(rolesArb, storeCountArb, (roles, accessibleStoreCount) => {
        const config = deriveShellConfig({ roles, accessibleStoreCount });
        const regions = mountedRegions(config);

        // Exactement six Region, identifiées de façon unique (Req. 16.4).
        expect(regions).toHaveLength(6);
        expect(new Set(regions).size).toBe(6);

        // L'ensemble rendu correspond exactement à l'ensemble autorisé (Req. 1.2, 16.5).
        expect(new Set(regions)).toEqual(EXPECTED);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 14 (bis) — config null ⇒ toujours les six Region.
  it('Property 14 — configuration absente (null) ⇒ les six Region restent montées', () => {
    const regions = mountedRegions(null);
    expect(new Set(regions)).toEqual(EXPECTED);
  });
});
