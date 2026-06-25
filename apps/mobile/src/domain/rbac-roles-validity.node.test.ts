/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 19 : Validité de l'ensemble des rôles RBAC (tâche 10.2).
 *
 * **Validates: Requirements 8.1**
 *
 * Feature: mobile-expo-rewrite, Property 19: Pour toute chaîne de caractères, elle est reconnue
 * comme rôle si et seulement si elle appartient exactement à l'ensemble des 7 rôles
 * { super_admin, owner, manager, cashier, stock_keeper, accountant, sales_rep }.
 *
 * Le test exerce la garde de type `isRole` du moteur RBAC pur (`domain/rbac.ts`). L'oracle de
 * référence est l'appartenance exacte à l'ensemble {@link ROLES}. Les générateurs combinent
 * volontairement :
 *   - les 7 rôles valides (cas « reconnu »),
 *   - des chaînes arbitraires (espace Unicode complet, quasi toujours hors ensemble),
 *   - des chaînes « pièges » dérivées des rôles valides (variations de casse, espaces, suffixes),
 * afin de démontrer l'équivalence (« si et seulement si ») dans les deux sens.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { ROLES, isRole } from './rbac';

/** Oracle de référence : appartenance EXACTE à l'ensemble des 7 rôles reconnus. */
const VALID_ROLES: ReadonlySet<string> = new Set<string>(ROLES);

/** Nombre minimal d'itérations exigé pour une propriété (≥ 100). */
const NUM_RUNS = 300;

/**
 * Générateur de chaînes « pièges » proches d'un rôle valide : variations de casse, espaces
 * de bordure, suffixes/préfixes. Aucune ne doit être reconnue (l'ensemble est fermé et exact).
 */
const nearMissRole = fc
  .constantFrom(...ROLES)
  .chain((role) =>
    fc.constantFrom(
      role.toUpperCase(),
      ` ${role}`,
      `${role} `,
      `${role}s`,
      `_${role}`,
      role.replace('_', '-'),
      role.replace('_', ' '),
    ),
  );

describe('Property 19 — Validité de l\'ensemble des rôles RBAC (isRole, Req. 8.1)', () => {
  it('reconnaît une chaîne comme rôle SI ET SEULEMENT SI elle appartient exactement aux 7 rôles', () => {
    const candidate = fc.oneof(
      { weight: 3, arbitrary: fc.string({ unit: 'binary' }) },
      { weight: 2, arbitrary: fc.constantFrom(...ROLES) },
      { weight: 2, arbitrary: nearMissRole },
      { weight: 1, arbitrary: fc.string() },
    );

    fc.assert(
      fc.property(candidate, (value) => {
        // Équivalence stricte (« si et seulement si ») avec l'oracle d'appartenance exacte.
        expect(isRole(value)).toBe(VALID_ROLES.has(value));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('accepte exactement et uniquement chacun des 7 rôles valides', () => {
    for (const role of ROLES) {
      expect(isRole(role)).toBe(true);
    }
    // L'ensemble contient bien exactement 7 rôles distincts.
    expect(VALID_ROLES.size).toBe(7);
  });

  it('rejette les valeurs non-string et les chaînes hors ensemble', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.constant(undefined),
          fc.object(),
          fc.array(fc.string()),
        ),
        (nonString) => {
          expect(isRole(nonString)).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
