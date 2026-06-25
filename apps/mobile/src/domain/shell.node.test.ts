/**
 * @jest-environment node
 *
 * Tests de propriété (fast-check) — configuration adaptative de la Coquille_Maps
 * (`domain/shell.ts`). Une propriété par test, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { ROLES, type Role } from './rbac';
import { isRolePatron } from './multi-store';
import {
  resolveAvatarAction,
  chipsForRole,
  roleButtonTargetForRole,
  deriveShellConfig,
  MAX_CHIPS,
  type ChipKind,
} from './shell';

/** Générateur d'un rôle RBAC reconnu. */
const roleArb: fc.Arbitrary<Role> = fc.constantFrom(...ROLES);

/** Générateur d'un ensemble de rôles (0..3), pouvant être vide (rôle indéterminé). */
const rolesArb: fc.Arbitrary<readonly Role[]> = fc.array(roleArb, {
  maxLength: 3,
});

/** Nombre de magasins accessibles (≥ 0), avec valeurs frontière 0/1/2. */
const storeCountArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.nat({ max: 50 }) },
  { weight: 3, arbitrary: fc.constantFrom(0, 1, 2, 3) },
);

/** Familles de `kind` de Chip autorisées par rôle (oracle indépendant — Req. 4.2-4.8). */
const ALLOWED_CHIP_KINDS: Readonly<Record<Role, ReadonlySet<ChipKind>>> = {
  owner: new Set<ChipKind>(['stock_alert', 'expense', 'overdue_credit']),
  cashier: new Set<ChipKind>(['category']),
  manager: new Set<ChipKind>(['stock_alert', 'local_purchase']),
  super_admin: new Set<ChipKind>(['monitoring']),
  sales_rep: new Set<ChipKind>(['category']),
  stock_keeper: new Set<ChipKind>(['stock_alert', 'transfer']),
  accountant: new Set<ChipKind>(['time_period']),
};

/** Familles financières interdites au Super Admin (Req. 4.8). */
const FINANCIAL_KINDS: ReadonlySet<ChipKind> = new Set<ChipKind>([
  'expense',
  'overdue_credit',
]);

/** Routes attendues du Bouton_Role par rôle (oracle indépendant — Req. 8.1-8.8). */
const EXPECTED_ROUTE: Readonly<Record<Role, string>> = {
  owner: '/tableau-de-bord',
  cashier: '/pos',
  manager: '/caisse-stock',
  super_admin: '/monitoring',
  sales_rep: '/pos',
  stock_keeper: '/stock',
  accountant: '/comptabilite',
};

describe('Coquille_Maps — configuration adaptative (shell.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 1: Décision d'action de l'avatar — store_selector ssi Role_Patron et ≥ 2 magasins ; profile + message si 0 magasin ; profile sinon.
  it('Property 1 — resolveAvatarAction décide selon Role_Patron et nombre de magasins', () => {
    fc.assert(
      fc.property(rolesArb, storeCountArb, (roles, count) => {
        const action = resolveAvatarAction(roles, count);
        const patron = isRolePatron(roles);

        if (patron && count >= 2) {
          expect(action.kind).toBe('store_selector');
          return;
        }
        expect(action.kind).toBe('profile');
        if (action.kind === 'profile') {
          if (count <= 0) {
            expect(action.noticeFr).not.toBeNull();
            expect((action.noticeFr ?? '').length).toBeGreaterThan(0);
          } else {
            expect(action.noticeFr).toBeNull();
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 3: Chips déterminés par le rôle — au plus 10 Chip, kind conforme au métier, dépend uniquement du rôle ; rôle sans chip ⇒ liste vide.
  it('Property 3 — chipsForRole renvoie ≤ 10 Chip conformes et déterministes par rôle', () => {
    fc.assert(
      fc.property(roleArb, (role) => {
        const chips = chipsForRole(role);
        // ≤ 10 Chip (Req. 4.2-4.8).
        expect(chips.length).toBeLessThanOrEqual(MAX_CHIPS);
        // Chaque kind appartient au métier du rôle ; libellé FR non vide.
        for (const chip of chips) {
          expect(ALLOWED_CHIP_KINDS[role].has(chip.kind)).toBe(true);
          expect(chip.labelFr.length).toBeGreaterThan(0);
        }
        // Super Admin : aucune famille financière (Req. 4.8).
        if (role === 'super_admin') {
          for (const chip of chips) {
            expect(FINANCIAL_KINDS.has(chip.kind)).toBe(false);
          }
        }
        // Déterminisme : dépend uniquement du rôle (aucun résidu) — Req. 4.11.
        expect(chipsForRole(role)).toEqual(chips);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 4: Destination du bouton rôle — libellé ≤ 20 car., enabled:true et route attendue pour chaque rôle ; enabled:false si aucun écran principal.
  it('Property 4 — roleButtonTargetForRole renvoie la destination attendue par rôle', () => {
    fc.assert(
      fc.property(roleArb, (role) => {
        const target = roleButtonTargetForRole(role);
        expect(target.enabled).toBe(true);
        expect(target.route).toBe(EXPECTED_ROUTE[role]);
        expect(target.labelFr.length).toBeGreaterThan(0);
        expect(target.labelFr.length).toBeLessThanOrEqual(20);
        expect(target.icon.length).toBeGreaterThan(0);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 4 (bis) — rôle indéterminé (null) ⇒ Bouton_Role désactivé.
  it('Property 4 — roleButtonTargetForRole(null) renvoie un bouton désactivé non vide', () => {
    const target = roleButtonTargetForRole(null);
    expect(target.enabled).toBe(false);
    expect(target.labelFr.length).toBeGreaterThan(0);
  });

  // Feature: mobile-maps-shell-ui, Property 5: Complétude et adaptation de la config — deriveShellConfig renvoie les 3 éléments adaptatifs en un calcul pur ; avatar et bouton rôle jamais vides ; chips éventuellement vides ; resolution=indeterminate si rôle indéterminé.
  it('Property 5 — deriveShellConfig est complète, adaptative et pure', () => {
    fc.assert(
      fc.property(rolesArb, storeCountArb, (roles, count) => {
        const config = deriveShellConfig({ roles, accessibleStoreCount: count });

        // Les trois éléments adaptatifs sont présents en un seul calcul (Req. 11.1).
        expect(config.avatarAction).toBeDefined();
        expect(config.roleButton).toBeDefined();
        expect(Array.isArray(config.chips)).toBe(true);

        // Avatar et Bouton_Role ne sont jamais vides (Req. 11.3) ; chips ≤ 10.
        expect(config.roleButton.labelFr.length).toBeGreaterThan(0);
        expect(config.chips.length).toBeLessThanOrEqual(MAX_CHIPS);

        // Pureté : même entrée ⇒ même sortie (aucun résidu) — Req. 11.2.
        expect(
          deriveShellConfig({ roles, accessibleStoreCount: count }),
        ).toEqual(config);

        // resolution reflète la détermination du rôle (Req. 11.4).
        const hasRecognizedRole = roles.length > 0;
        if (!hasRecognizedRole) {
          expect(config.resolution).toBe('indeterminate');
          expect(config.roleButton.enabled).toBe(false);
          expect(config.chips.length).toBe(0);
        } else {
          expect(config.resolution).toBe('resolved');
        }
      }),
      { numRuns: 300 },
    );
  });
});
