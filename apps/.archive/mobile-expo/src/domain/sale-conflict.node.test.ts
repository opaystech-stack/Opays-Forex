/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 10 : Conflit de ventes — conserver les deux
 * (tâche 7.7).
 *
 * Feature: mobile-expo-rewrite, Property 10: Conflit de ventes — conserver les deux : pour tout
 * couple de ventes concurrentes synchronisées, la résolution produit deux enregistrements
 * distincts (aucun écrasement).
 *
 * **Validates: Requirements 4.6**
 *
 * Logique pure du domaine (`resolveConflict`, src/domain/conflict.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { resolveConflict, type Versioned } from './conflict';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Vente versionnée concurrente : identité (`id`) + métadonnées de version +
 * quelques champs métier arbitraires, suffisants pour détecter tout écrasement
 * ou toute mutation des enregistrements d'origine.
 */
interface SaleFixture extends Versioned {
  readonly id: string;
  readonly totalMinor: number;
  readonly currency: string;
}

/** Génère une vente concurrente arbitraire. */
const saleArb: fc.Arbitrary<SaleFixture> = fc.record({
  id: fc.uuid(),
  totalMinor: fc.integer({ min: 1, max: 999_999_999_999 }),
  currency: fc.constantFrom('CDF', 'USD', 'EUR'),
  updatedAt: fc.integer({ min: 0, max: 4_000_000_000_000 }),
  version: fc.integer({ min: 1, max: 1000 }),
});

describe('Property 10 — Conflit de ventes : conserver les deux (Req. 4.6)', () => {
  // Feature: mobile-expo-rewrite, Property 10: Conflit de ventes — conserver les deux
  it('produit deux enregistrements distincts sans écrasement pour tout couple de ventes concurrentes', () => {
    fc.assert(
      fc.property(saleArb, saleArb, (local, remote) => {
        const res = resolveConflict('sale', local, remote);

        // Stratégie « conserver les deux » : aucun écrasement.
        expect(res.kind).toBe('sale');
        expect(res.strategy).toBe('keep_both');

        // Exactement deux enregistrements résolus, et ce sont bien les deux variantes
        // d'origine (références préservées : aucune mutation, aucune perte).
        expect(res.resolved).toHaveLength(2);
        expect(res.resolved).toContain(local);
        expect(res.resolved).toContain(remote);

        // Les deux enregistrements sont conservés intacts (aucun champ écrasé), quel que
        // soit l'ordre de version/horodatage entre eux.
        expect(res.resolved[0]).toEqual(local);
        expect(res.resolved[1]).toEqual(remote);

        // Les ventes étant toujours conservées telles quelles, aucune alerte responsable
        // n'est émise (contrairement aux conflits de crédits/stock).
        expect(res.alert).toBeNull();
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
