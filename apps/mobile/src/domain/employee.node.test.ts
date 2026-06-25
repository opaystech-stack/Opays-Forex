/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 21 : Validation de fiche employé (tâche 10.5).
 *
 * Feature: mobile-expo-rewrite, Property 21: Validation de fiche employé : pour toute saisie de
 * création d'employé, la création aboutit si et seulement si tous les champs obligatoires sont
 * présents ; sinon elle est rejetée, les données saisies conservées, et un message en français
 * nomme le champ manquant.
 *
 * **Validates: Requirements 8.8**
 *
 * Logique pure du domaine (`validateEmployeeInput`, src/domain/employee.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  validateEmployeeInput,
  EMPLOYEE_NAME_MAX_LENGTH,
  type EmployeeDraft,
} from './employee';
import { ROLES } from './rbac';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Nom valide : non vide après trim, borné. */
const validNameArb: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: EMPLOYEE_NAME_MAX_LENGTH })
  .filter((s) => s.trim().length > 0 && s.length <= EMPLOYEE_NAME_MAX_LENGTH);

/** Attribution rôle/magasin valide : au moins une entrée, magasin non vide, rôle reconnu. */
const validRolesByStoreArb: fc.Arbitrary<Record<string, string>> = fc.dictionary(
  fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0),
  fc.constantFrom(...ROLES),
  { minKeys: 1, maxKeys: 4 },
);

/** Saisie entièrement valide. */
const validDraftArb: fc.Arbitrary<EmployeeDraft> = fc.record({
  name: validNameArb,
  rolesByStore: validRolesByStoreArb,
});

/** Saisie invalide : au moins un champ obligatoire manquant ou invalide. */
const invalidDraftArb: fc.Arbitrary<EmployeeDraft> = fc
  .record({
    name: fc.oneof(
      fc.constant<string | null | undefined>(undefined),
      fc.constant<string | null | undefined>(null),
      fc.constant(''),
      fc.constantFrom('   ', '\t', '\n'),
      validNameArb,
    ),
    rolesByStore: fc.oneof(
      fc.constant<Record<string, unknown> | null | undefined>(undefined),
      fc.constant<Record<string, unknown> | null | undefined>(null),
      fc.constant<Record<string, unknown>>({}),
      // Magasin avec identifiant vide.
      fc.constant<Record<string, unknown>>({ '': 'owner' }),
      // Rôle hors des 7 rôles reconnus.
      fc.dictionary(
        fc.string({ minLength: 1, maxLength: 8 }).filter((s) => s.trim().length > 0),
        fc.string().filter((r) => !(ROLES as readonly string[]).includes(r)),
        { minKeys: 1, maxKeys: 3 },
      ),
      validRolesByStoreArb,
    ),
  })
  // Garder uniquement les saisies réellement invalides.
  .filter((draft) => !validateEmployeeInput(draft).valid);

describe('Property 21 — Validation de fiche employé (Req. 8.8)', () => {
  // Feature: mobile-expo-rewrite, Property 21: Validation de fiche employé
  it('aboutit si et seulement si tous les champs obligatoires sont présents (sinon rejet + message FR nommant le champ)', () => {
    fc.assert(
      fc.property(fc.oneof(validDraftArb, invalidDraftArb), (draft) => {
        const result = validateEmployeeInput(draft);

        // Sens « <= » : on recalcule indépendamment si tous les champs obligatoires sont
        // présents et valides, et on vérifie le biconditionnel.
        const nameOk =
          typeof draft.name === 'string' &&
          draft.name.trim().length > 0 &&
          draft.name.length <= EMPLOYEE_NAME_MAX_LENGTH;
        const raw = draft.rolesByStore;
        const rolesPresent =
          raw != null && typeof raw === 'object' && Object.keys(raw).length > 0;
        const rolesOk =
          rolesPresent &&
          Object.entries(raw as Record<string, unknown>).every(
            ([storeId, role]) =>
              storeId.trim().length > 0 && (ROLES as readonly string[]).includes(role as string),
          );
        const allRequiredPresent = nameOk && rolesOk;

        // Biconditionnel : valid <=> tous les champs obligatoires présents et valides.
        expect(result.valid).toBe(allRequiredPresent);

        if (result.valid) {
          // Données normalisées conservées (nom trimé non vide, au moins un rôle).
          expect(result.value.name).toBe((draft.name as string).trim());
          expect(Object.keys(result.value.rolesByStore).length).toBeGreaterThan(0);
        } else {
          // Rejet : champ fautif identifié + message en français le nommant (Req. 8.8).
          expect(['nom', 'rolesByStore']).toContain(result.field);
          expect(typeof result.message).toBe('string');
          expect(result.message.length).toBeGreaterThan(0);
          // Le message nomme le champ fautif en français.
          const expectedLabel = result.field === 'nom' ? 'nom' : 'rôle par magasin';
          expect(result.message).toContain(expectedLabel);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
