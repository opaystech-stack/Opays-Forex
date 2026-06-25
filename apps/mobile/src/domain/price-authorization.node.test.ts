/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 32 : Transition d'autorisation de réduction
 * (tâche 21.7).
 *
 * Feature: mobile-expo-rewrite, Property 32: Pour toute ligne de vente bloquée sous le
 * Prix_Plancher, une Demande_Autorisation_Reduction accordée autorise la validation au prix
 * négocié inférieur au plancher, tandis qu'une demande refusée maintient le blocage, conserve le
 * prix saisi et indique le refus.
 *
 * **Validates: Requirements 11.7, 11.8**
 *
 * Logique pure du domaine (`requestPriceReduction`, `decidePriceReduction`,
 * `evaluateNegotiatedLine`, src/domain/price-authorization.ts) — aucune I/O. Le test tourne dans
 * le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  decidePriceReduction,
  evaluateNegotiatedLine,
  requestPriceReduction,
} from './price-authorization';
import { type PriceTriplet } from './price-policy';
import { ROLE_PATRON_ROLES } from './multi-store';
import { ROLES, type Role } from './rbac';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Génère un cas « ligne bloquée sous le Prix_Plancher » : un triplet de prix valide
 * (`cost ≤ floor ≤ initial`, Req. 11.1) avec un Prix_Plancher ≥ 2 (pour laisser de la place sous
 * le plancher) et un prix saisi strictement inférieur au Prix_Plancher (Req. 11.4).
 */
const blockedCaseArb: fc.Arbitrary<{
  triplet: PriceTriplet;
  enteredMinor: number;
}> = fc
  .record({
    floorMinor: fc.integer({ min: 2, max: 999_999_999 }),
    currency: fc.constantFrom('CDF', 'USD', 'EUR'),
  })
  .chain(({ floorMinor, currency }) =>
    fc.record({
      costMinor: fc.integer({ min: 1, max: floorMinor }),
      floorMinor: fc.constant(floorMinor),
      initialMinor: fc.integer({ min: floorMinor, max: 999_999_999_999 }),
      currency: fc.constant(currency),
      // Prix négocié strictement sous le Prix_Plancher → ligne bloquée (Req. 11.4).
      enteredMinor: fc.integer({ min: 1, max: floorMinor - 1 }),
    }),
  )
  .map(({ costMinor, floorMinor, initialMinor, currency, enteredMinor }) => ({
    triplet: { costMinor, floorMinor, initialMinor, currency },
    enteredMinor,
  }));

/** Ensemble de rôles conférant le Role_Patron (au moins un owner/super_admin présent). */
const patronRolesArb: fc.Arbitrary<readonly Role[]> = fc
  .tuple(
    fc.constantFrom(...ROLE_PATRON_ROLES),
    fc.array(fc.constantFrom(...ROLES), { maxLength: 3 }),
  )
  .map(([patron, extra]) => [...extra, patron]);

describe('Property 32 — Transition d’autorisation de réduction (Req. 11.7, 11.8)', () => {
  // Feature: mobile-expo-rewrite, Property 32: Transition d'autorisation de réduction
  it('accord → validation au prix négocié sous plancher ; refus → blocage maintenu, prix conservé, refus indiqué', () => {
    fc.assert(
      fc.property(
        blockedCaseArb,
        patronRolesArb,
        fc.uuid(),
        fc.uuid(),
        ({ triplet, enteredMinor }, patronRoles, lineRef, reqId) => {
          // La ligne est bien bloquée sous le Prix_Plancher avant toute dérogation (Req. 11.4).
          const blocked = evaluateNegotiatedLine(triplet, enteredMinor, 'none');
          expect(blocked.sellable).toBe(false);

          // Une Demande_Autorisation_Reduction est créée en attente (Req. 11.6).
          const reqResult = requestPriceReduction(triplet, enteredMinor, lineRef, reqId);
          expect(reqResult.ok).toBe(true);
          if (!reqResult.ok) {
            return;
          }
          expect(reqResult.request.status).toBe('pending');
          expect(reqResult.request.requestedPriceMinor).toBe(enteredMinor);

          // --- Demande ACCORDÉE (Req. 11.7) ---
          const grant = decidePriceReduction(reqResult.request, true, patronRoles);
          expect(grant.ok).toBe(true);
          if (!grant.ok) {
            return;
          }
          expect(grant.request.status).toBe('granted');
          expect(grant.negotiationStatus).toBe('authorized');
          // Le prix négocié sous le plancher est conservé sur la demande accordée.
          expect(grant.request.requestedPriceMinor).toBe(enteredMinor);
          // La ligne devient validable au prix négocié inférieur au Prix_Plancher.
          const grantedLine = evaluateNegotiatedLine(triplet, enteredMinor, grant.negotiationStatus);
          expect(grantedLine.sellable).toBe(true);
          expect(grantedLine.negotiationStatus).toBe('authorized');
          expect(grantedLine.refusalIndicated).toBe(false);

          // --- Demande REFUSÉE (Req. 11.8) ---
          const refuse = decidePriceReduction(reqResult.request, false, patronRoles);
          expect(refuse.ok).toBe(true);
          if (!refuse.ok) {
            return;
          }
          expect(refuse.request.status).toBe('refused');
          expect(refuse.negotiationStatus).toBe('refused');
          // Le prix saisi est conservé (Req. 11.8).
          expect(refuse.request.requestedPriceMinor).toBe(enteredMinor);
          // Le blocage est maintenu et le refus est indiqué (Req. 11.8).
          const refusedLine = evaluateNegotiatedLine(triplet, enteredMinor, refuse.negotiationStatus);
          expect(refusedLine.sellable).toBe(false);
          expect(refusedLine.negotiationStatus).toBe('refused');
          expect(refusedLine.refusalIndicated).toBe(true);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
