/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 11 : Conflit de crédits — conserver les deux + alerte
 * (tâche 7.8).
 *
 * Feature: mobile-expo-rewrite, Property 11: Conflit de crédits — conserver les deux + alerte :
 * pour tout couple de crédits clients concurrents (y compris sur la même fiche), la résolution
 * conserve les deux crédits sans écrasement et émet une alerte au responsable identifiant la fiche.
 *
 * **Validates: Requirements 4.7, 21.6**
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
 * Crédit client versionné concurrent : identité de la fiche (`customerId`),
 * identité du crédit (`id`), métadonnées de version + champs métier arbitraires,
 * suffisants pour détecter tout écrasement ou toute mutation des enregistrements
 * d'origine.
 */
interface CreditFixture extends Versioned {
  readonly id: string;
  readonly customerId: string;
  readonly amountMinor: number;
  readonly currency: string;
}

/**
 * Génère un couple de crédits concurrents. Le second réutilise *parfois* la
 * fiche (`customerId`) du premier afin de couvrir explicitement le cas « même
 * fiche » exigé par la propriété (Req. 21.6), tout en conservant deux crédits
 * d'identités (`id`) distinctes.
 */
const creditPairArb: fc.Arbitrary<readonly [CreditFixture, CreditFixture]> = fc
  .record({
    localCustomerId: fc.uuid(),
    remoteCustomerId: fc.uuid(),
    sameFiche: fc.boolean(),
    localId: fc.uuid(),
    remoteId: fc.uuid(),
    localAmount: fc.integer({ min: 1, max: 999_999_999_999 }),
    remoteAmount: fc.integer({ min: 1, max: 999_999_999_999 }),
    localCurrency: fc.constantFrom('CDF', 'USD', 'EUR'),
    remoteCurrency: fc.constantFrom('CDF', 'USD', 'EUR'),
    localUpdatedAt: fc.integer({ min: 0, max: 4_000_000_000_000 }),
    remoteUpdatedAt: fc.integer({ min: 0, max: 4_000_000_000_000 }),
    localVersion: fc.integer({ min: 1, max: 1000 }),
    remoteVersion: fc.integer({ min: 1, max: 1000 }),
  })
  .map((r) => {
    const local: CreditFixture = {
      id: r.localId,
      customerId: r.localCustomerId,
      amountMinor: r.localAmount,
      currency: r.localCurrency,
      updatedAt: r.localUpdatedAt,
      version: r.localVersion,
    };
    const remote: CreditFixture = {
      id: r.remoteId,
      // « même fiche » : le crédit distant porte sur la fiche du crédit local.
      customerId: r.sameFiche ? r.localCustomerId : r.remoteCustomerId,
      amountMinor: r.remoteAmount,
      currency: r.remoteCurrency,
      updatedAt: r.remoteUpdatedAt,
      version: r.remoteVersion,
    };
    return [local, remote] as const;
  });

describe('Property 11 — Conflit de crédits : conserver les deux + alerte (Req. 4.7, 21.6)', () => {
  // Feature: mobile-expo-rewrite, Property 11: Conflit de crédits — conserver les deux + alerte
  it('conserve les deux crédits sans écrasement et émet une alerte responsable identifiant la fiche', () => {
    fc.assert(
      fc.property(creditPairArb, ([local, remote]) => {
        const res = resolveConflict('credit', local, remote);

        // Stratégie « conserver les deux » : aucun écrasement.
        expect(res.kind).toBe('credit');
        expect(res.strategy).toBe('keep_both');

        // Exactement deux enregistrements résolus, et ce sont bien les deux variantes
        // d'origine (références préservées : aucune mutation, aucune perte), y compris
        // lorsque les deux crédits portent sur la même fiche.
        expect(res.resolved).toHaveLength(2);
        expect(res.resolved).toContain(local);
        expect(res.resolved).toContain(remote);
        expect(res.resolved[0]).toEqual(local);
        expect(res.resolved[1]).toEqual(remote);

        // Une alerte au responsable est émise, signalant le conflit de crédits.
        expect(res.alert).not.toBeNull();
        expect(res.alert?.reason).toBe('credit_conflict');
        expect(res.alert?.kind).toBe('credit');

        // La fiche concernée reste identifiable à partir des enregistrements conservés
        // (les `customerId` ne sont ni écrasés ni perdus par la résolution).
        const fiches = res.resolved.map((c) => (c as CreditFixture).customerId);
        expect(fiches).toContain(local.customerId);
        expect(fiches).toContain(remote.customerId);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
