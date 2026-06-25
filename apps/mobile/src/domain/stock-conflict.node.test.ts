/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 12 : Conflit de stock — dernier-écrit-gagne + alerte
 * (tâche 7.9).
 *
 * Feature: mobile-expo-rewrite, Property 12: Conflit de stock — dernier-écrit-gagne + alerte : pour
 * tout couple d'ajustements de stock concurrents, le résultat est la valeur de l'ajustement à
 * l'horodatage le plus récent et une alerte est émise au responsable.
 *
 * **Validates: Requirements 4.8**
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
 * Ajustement de stock versionné concurrent : identité (`id`) + métadonnées de
 * version (`updatedAt`, `version`) + champs métier arbitraires, suffisants pour
 * vérifier que la variante conservée est bien celle de l'horodatage le plus
 * récent (et qu'aucune mutation n'est introduite).
 */
interface StockAdjustmentFixture extends Versioned {
  readonly id: string;
  readonly productId: string;
  readonly storeId: string;
  /** Quantité résultante de l'ajustement (entier, signé pour couvrir hausses et baisses). */
  readonly quantity: number;
}

/** Génère un ajustement de stock concurrent arbitraire. */
const stockAdjustmentArb: fc.Arbitrary<StockAdjustmentFixture> = fc.record({
  id: fc.uuid(),
  productId: fc.uuid(),
  storeId: fc.uuid(),
  quantity: fc.integer({ min: -999_999, max: 999_999 }),
  updatedAt: fc.integer({ min: 0, max: 4_000_000_000_000 }),
  version: fc.integer({ min: 1, max: 1000 }),
});

/**
 * Variante attendue par la règle dernier-écrit-gagne (réplique l'ordre du
 * domaine) : `updatedAt` décroissant d'abord ; à égalité, `version`
 * décroissante ; à égalité parfaite, le distant (`remote`) fait autorité.
 */
function expectedWinner<T extends Versioned>(local: T, remote: T): T {
  if (remote.updatedAt !== local.updatedAt) {
    return remote.updatedAt > local.updatedAt ? remote : local;
  }
  if (remote.version !== local.version) {
    return remote.version > local.version ? remote : local;
  }
  return remote;
}

describe('Property 12 — Conflit de stock : dernier-écrit-gagne + alerte (Req. 4.8)', () => {
  // Feature: mobile-expo-rewrite, Property 12: Conflit de stock — dernier-écrit-gagne + alerte
  it("conserve l'ajustement à l'horodatage le plus récent et émet une alerte responsable, pour tout couple d'ajustements concurrents", () => {
    fc.assert(
      fc.property(stockAdjustmentArb, stockAdjustmentArb, (local, remote) => {
        const res = resolveConflict('stock_movement', local, remote);

        // Stratégie dernier-écrit-gagne : un unique enregistrement conservé.
        expect(res.kind).toBe('stock_movement');
        expect(res.strategy).toBe('last_write_wins');
        expect(res.resolved).toHaveLength(1);

        const kept = res.resolved[0];
        if (kept === undefined) {
          throw new Error('résolution invalide : aucun enregistrement conservé');
        }

        // La variante conservée est l'une des deux variantes d'origine, intacte
        // (aucune mutation, aucun champ fabriqué).
        expect([local, remote]).toContain(kept);

        // Cœur de la propriété : la valeur retenue est celle de l'horodatage le plus
        // récent (l'`updatedAt` conservé égale le maximum des deux).
        expect(kept.updatedAt).toBe(Math.max(local.updatedAt, remote.updatedAt));

        // Détermination complète (avec départage version puis autorité backend) :
        // la variante conservée est exactement le « dernier écrit ».
        expect(kept).toEqual(expectedWinner(local, remote));

        // Une alerte est toujours émise au responsable pour un conflit de stock.
        expect(res.alert).not.toBeNull();
        expect(res.alert).toEqual({ reason: 'stock_conflict', kind: 'stock_movement' });
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
