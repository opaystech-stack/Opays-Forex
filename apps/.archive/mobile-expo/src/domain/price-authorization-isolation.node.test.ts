/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 33 : Isolation d'une ligne en attente d'autorisation
 * (tâche 21.8).
 *
 * Feature: mobile-expo-rewrite, Property 33: Isolation d'une ligne en attente d'autorisation : pour
 * toute vente comportant une ligne en attente d'autorisation (y compris hors ligne) et d'autres
 * lignes valides, la ligne en attente reste bloquée tandis que les autres lignes peuvent être
 * enregistrées localement et validées indépendamment.
 *
 * **Validates: Requirements 11.9**
 *
 * Logique pure du domaine (`partitionNegotiatedDraft`, src/domain/price-authorization.ts) — aucune
 * I/O. La partition est appliquée hors réseau : c'est précisément le scénario « y compris hors
 * ligne » du Req. 11.9 (aucune dépendance à la connexion). Le test tourne dans le projet Jest
 * « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { partitionNegotiatedDraft } from './price-authorization';
import { type PriceTriplet } from './price-policy';
import { type NegotiationStatus, type SaleLineDraft } from './sale';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Plan de ligne concret : le triplet de l'article, le prix saisi (ou `null` → Prix_Initial), le
 * statut de négociation, et l'attendu après partition.
 */
interface LinePlan {
  readonly triplet: PriceTriplet;
  readonly qty: number;
  readonly unitPriceMinor: number | null;
  readonly negotiationStatus: NegotiationStatus;
  /** `true` si la ligne doit finir dans `blocked` (en attente), `false` si `validatable`. */
  readonly expectBlocked: boolean;
  /** Statut de négociation attendu sur la ligne résultante (si validable). */
  readonly expectedStatus: NegotiationStatus;
}

/**
 * Ligne **en attente d'autorisation** : prix strictement sous le Prix_Plancher, statut
 * `pending_authorization` → doit rester bloquée (Req. 11.9).
 */
const pendingPlanArb: fc.Arbitrary<LinePlan> = fc
  .record({
    floorMinor: fc.integer({ min: 2, max: 1_000_000 }),
    qty: fc.integer({ min: 1, max: 999 }),
    initOver: fc.integer({ min: 0, max: 1_000_000 }),
    dRaw: fc.integer({ min: 0, max: 1_000_000_000 }),
  })
  .map((r) => {
    const d = 1 + (r.dRaw % (r.floorMinor - 1)); // 1 ≤ d ≤ floor - 1
    return {
      triplet: {
        costMinor: 1,
        floorMinor: r.floorMinor,
        initialMinor: r.floorMinor + r.initOver,
        currency: 'CDF',
      },
      qty: r.qty,
      unitPriceMinor: r.floorMinor - d, // < Prix_Plancher
      negotiationStatus: 'pending_authorization' as NegotiationStatus,
      expectBlocked: true,
      expectedStatus: 'pending_authorization' as NegotiationStatus,
    };
  });

/**
 * Ligne validable « au moins au Prix_Plancher » : prix ≥ Prix_Plancher (ou `null` → Prix_Initial,
 * toujours ≥ Prix_Plancher), statut `none` → validable indépendamment (Req. 11.5).
 */
const atOrAbovePlanArb: fc.Arbitrary<LinePlan> = fc
  .record({
    floorMinor: fc.integer({ min: 1, max: 1_000_000 }),
    qty: fc.integer({ min: 1, max: 999 }),
    over: fc.integer({ min: 0, max: 1_000_000 }),
    initExtra: fc.integer({ min: 0, max: 1_000_000 }),
    useNull: fc.boolean(),
  })
  .map((r) => ({
    triplet: {
      costMinor: 1,
      floorMinor: r.floorMinor,
      initialMinor: r.floorMinor + r.over + r.initExtra,
      currency: 'CDF',
    },
    qty: r.qty,
    unitPriceMinor: r.useNull ? null : r.floorMinor + r.over, // ≥ Prix_Plancher
    negotiationStatus: 'none' as NegotiationStatus,
    expectBlocked: false,
    expectedStatus: 'none' as NegotiationStatus,
  }));

/**
 * Ligne validable par **dérogation accordée** : prix sous le Prix_Plancher mais statut
 * `authorized` → validable au prix négocié (Req. 11.7), donc indépendante de toute ligne en
 * attente.
 */
const authorizedBelowPlanArb: fc.Arbitrary<LinePlan> = fc
  .record({
    floorMinor: fc.integer({ min: 2, max: 1_000_000 }),
    qty: fc.integer({ min: 1, max: 999 }),
    initOver: fc.integer({ min: 0, max: 1_000_000 }),
    dRaw: fc.integer({ min: 0, max: 1_000_000_000 }),
  })
  .map((r) => {
    const d = 1 + (r.dRaw % (r.floorMinor - 1));
    return {
      triplet: {
        costMinor: 1,
        floorMinor: r.floorMinor,
        initialMinor: r.floorMinor + r.initOver,
        currency: 'CDF',
      },
      qty: r.qty,
      unitPriceMinor: r.floorMinor - d, // < Prix_Plancher mais accordé
      negotiationStatus: 'authorized' as NegotiationStatus,
      expectBlocked: false,
      expectedStatus: 'authorized' as NegotiationStatus,
    };
  });

/** Une « autre ligne valide » : au-dessus du plancher ou dérogation accordée. */
const validatablePlanArb: fc.Arbitrary<LinePlan> = fc.oneof(
  atOrAbovePlanArb,
  authorizedBelowPlanArb,
);

describe("Property 33 — Isolation d'une ligne en attente d'autorisation (Req. 11.9)", () => {
  // Feature: mobile-expo-rewrite, Property 33: Isolation d'une ligne en attente d'autorisation
  it("garde la (les) ligne(s) en attente bloquée(s) sans empêcher la validation indépendante des autres lignes", () => {
    fc.assert(
      fc.property(
        // Au moins une ligne en attente d'autorisation…
        fc.array(pendingPlanArb, { minLength: 1, maxLength: 5 }),
        // …et un nombre arbitraire (éventuellement nul) d'autres lignes valides.
        fc.array(validatablePlanArb, { maxLength: 8 }),
        (pendings, valids) => {
          const plans: LinePlan[] = [...pendings, ...valids];

          // Identifiants d'article uniques (un par ligne) pour relier entrée ↔ sortie.
          const lines: SaleLineDraft[] = plans.map((p, i) => ({
            productId: `p-${i}`,
            qty: p.qty,
            unitPriceMinor: p.unitPriceMinor,
            negotiationStatus: p.negotiationStatus,
          }));
          const priceByProductId = new Map<string, PriceTriplet>(
            plans.map((p, i) => [`p-${i}`, p.triplet]),
          );

          // Copie défensive pour vérifier l'absence de mutation des entrées (fonction pure).
          const linesSnapshot = lines.map((l) => ({ ...l }));

          const { validatable, blocked } = partitionNegotiatedDraft(lines, priceByProductId);

          // Partition exhaustive et disjointe : chaque ligne est soit validable, soit bloquée.
          expect(validatable.length + blocked.length).toBe(plans.length);
          expect(blocked.length).toBe(pendings.length);
          expect(validatable.length).toBe(valids.length);

          const blockedIds = new Set(blocked.map((b) => b.productId));
          const validatableIds = new Set(validatable.map((l) => l.productId));

          // Les lignes en attente (indices 0..pendings.length-1) restent bloquées et ne fuient
          // jamais dans le sous-ensemble validable.
          pendings.forEach((_, i) => {
            const id = `p-${i}`;
            expect(blockedIds.has(id)).toBe(true);
            expect(validatableIds.has(id)).toBe(false);

            const entry = blocked.find((b) => b.productId === id)!;
            expect(entry.index).toBe(i);
            expect(entry.state.sellable).toBe(false);
            expect(entry.state.negotiationStatus).toBe('pending_authorization');
          });

          // Les autres lignes valides sont toutes enregistrables/validables indépendamment, avec
          // le statut de négociation attendu, et ne sont jamais bloquées par les lignes en attente.
          valids.forEach((plan, j) => {
            const id = `p-${pendings.length + j}`;
            expect(validatableIds.has(id)).toBe(true);
            expect(blockedIds.has(id)).toBe(false);

            const out = validatable.find((l) => l.productId === id)!;
            expect(out.negotiationStatus).toBe(plan.expectedStatus);
          });

          // Indépendance : le sous-ensemble validable correspond exactement aux « autres lignes
          // valides », c.-à-d. la présence de lignes en attente ne retire aucune ligne valable.
          const expectedValidatableIds = valids.map((_, j) => `p-${pendings.length + j}`).sort();
          expect([...validatableIds].sort()).toEqual(expectedValidatableIds);

          // Pureté : aucune mutation des lignes d'entrée.
          expect(lines).toEqual(linesSnapshot);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
