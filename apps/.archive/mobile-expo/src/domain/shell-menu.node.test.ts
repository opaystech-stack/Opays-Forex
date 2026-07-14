/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Menu_Plus filtré par RBAC et gating
 * (`domain/shell-menu.ts`). Une propriété, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { ROLES, isAuthorized, type AppFunction, type Role } from './rbac';
import { isFeatureAllowed, type GatedFeature, type Tier } from './gating';
import {
  deriveShellMenu,
  selectShellMenuEntry,
  NO_MENU_ENTRIES_MESSAGE_FR,
} from './shell-menu';

/**
 * Oracle indépendant du catalogue Menu_Plus (miroir de `shell-menu.ts`). Si le
 * catalogue du domaine diverge, le test l'attrape.
 */
const ORACLE_CATALOG: readonly {
  id: string;
  fn: AppFunction;
  feature?: GatedFeature;
}[] = [
  { id: 'platform_admin', fn: 'platform_admin' },
  { id: 'employees', fn: 'manage_employees' },
  { id: 'stores', fn: 'manage_stores', feature: 'multi_store' },
  { id: 'subscription', fn: 'manage_subscription' },
  { id: 'advanced_reports', fn: 'view_financial_dashboard', feature: 'advanced_reports' },
];

const roleArb: fc.Arbitrary<Role> = fc.constantFrom(...ROLES);
const rolesArb: fc.Arbitrary<readonly Role[]> = fc.array(roleArb, {
  maxLength: 3,
});
const tierArb: fc.Arbitrary<Tier> = fc.constantFrom('free', 'pro', 'enterprise');

describe('Coquille_Maps — Menu_Plus filtré (shell-menu.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 9: Menu_Plus filtré par RBAC et gating — entrées présentées exactement celles autorisées par le RBAC ; entrée gatée par un palier supérieur ⇒ verrouillée ; la sélection d'une entrée verrouillée ne modifie jamais le palier.
  it('Property 9 — états RBAC/gating corrects et sélection sans mutation du palier', () => {
    fc.assert(
      fc.property(rolesArb, tierArb, (roles, tier) => {
        const view = deriveShellMenu({ roles, tier });
        const byId = new Map(view.entries.map((e) => [e.id, e]));

        for (const item of ORACLE_CATALOG) {
          const authorized = isAuthorized(roles, item.fn);
          const entry = byId.get(item.id);

          if (!authorized) {
            // Entrée non autorisée ⇒ masquée (omise) — Req. 10.2.
            expect(entry).toBeUndefined();
            continue;
          }

          // Entrée autorisée ⇒ présente (active ou verrouillée).
          expect(entry).toBeDefined();
          if (entry === undefined) {
            return;
          }

          const gatedOut =
            item.feature !== undefined && !isFeatureAllowed(tier, item.feature);

          if (gatedOut) {
            // Verrouillée avec invite de mise à niveau (Req. 10.3).
            expect(entry.state).toBe('locked');
            expect(entry.requiredTier).not.toBeNull();
            expect((entry.upgradeMessageFr ?? '').length).toBeGreaterThan(0);

            // Sélection d'une entrée verrouillée : palier inchangé, accès refusé (Req. 10.5).
            const selection = selectShellMenuEntry(entry, tier);
            expect(selection.tier).toBe(tier);
            expect(selection.accessGranted).toBe(false);
            expect(selection.upgradePromptFr).not.toBeNull();
          } else {
            // Active : accès accordé, aucune invite.
            expect(entry.state).toBe('active');
            expect(entry.requiredTier).toBeNull();
            const selection = selectShellMenuEntry(entry, tier);
            expect(selection.tier).toBe(tier);
            expect(selection.accessGranted).toBe(true);
          }
        }

        // Toute entrée présentée est autorisée par le RBAC (aucune fuite).
        for (const entry of view.entries) {
          expect(isAuthorized(roles, entry.requiredFunction)).toBe(true);
        }

        // État vide ssi aucune entrée (Req. 10.7).
        if (view.entries.length === 0) {
          expect(view.emptyMessageFr).toBe(NO_MENU_ENTRIES_MESSAGE_FR);
        } else {
          expect(view.emptyMessageFr).toBeNull();
        }
      }),
      { numRuns: 300 },
    );
  });
});
