/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 41 : Repli automatique vers le NLU local (tâche 24.7).
 *
 * Feature: mobile-expo-rewrite, Property 41: Repli automatique vers le NLU local : pour tout
 * traitement vocal où la latence réseau mesurée dépasse 2 secondes OU où aucun réseau n'est
 * disponible, le Parseur_NLU_Local est utilisé sans message « connexion requise » ni interruption
 * de la saisie en cours.
 *
 * **Validates: Requirements 15.1, 15.2**
 *
 * Aiguillage de la couche Data (`decideRecognitionSource` — décision pure — et
 * `ResilientDraftRecognizer.route` — aiguillage mesuré, src/data/local-nlu-recognizer.ts).
 * Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment
 * node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  NETWORK_LATENCY_FALLBACK_MS,
  ResilientDraftRecognizer,
  decideRecognitionSource,
  type BackendDraftRecognizer,
} from './local-nlu-recognizer';
import type { NetworkMonitor, NetworkState } from './sync-engine';
import type { RawRecognition } from '../domain/voice';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Reconnaissance backend fixe : la valeur importe peu, seule la source/le repli est testé ici. */
const BACKEND_RECOGNITION: RawRecognition = {
  kind: 'sale',
  fields: { productId: 'p1', qty: 2 },
  confidence: 0.95,
};

/** Backend résolvant immédiatement : la latence « mesurée » est pilotée par l'horloge injectée. */
const fastBackend: BackendDraftRecognizer = {
  recognize: async () => BACKEND_RECOGNITION,
};

/** Moniteur réseau de test à état fixe. */
function fakeNetwork(state: NetworkState): NetworkMonitor {
  return {
    getState: async () => state,
    subscribe: () => () => undefined,
  };
}

/**
 * Horloge monotone déterministe : 1er appel (début de mesure) → 0, appels suivants (fin de
 * mesure) → `latencyMs`. Permet de simuler une latence backend arbitraire sans attente réelle.
 */
function makeClock(latencyMs: number): () => number {
  const ticks = [0, latencyMs];
  let i = 0;
  return () => ticks[Math.min(i++, ticks.length - 1)] as number;
}

describe('Property 41 — Repli automatique vers le NLU local (Req. 15.1, 15.2)', () => {
  it('utilise le Parseur_NLU_Local dès que la latence dépasse 2 s OU qu’aucun réseau n’est disponible, sans « connexion requise » ni interruption', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.boolean(), // réseau disponible ?
        fc.boolean(), // type WiFi (sans incidence sur le repli)
        // Latence mesurée couvrant les deux côtés du seuil (≤ 2 s et > 2 s).
        fc.integer({ min: 0, max: 10_000 }),
        fc.string(), // transcription vocale arbitraire
        async (networkAvailable, isWifi, measuredLatencyMs, transcript) => {
          // Condition de repli de la Property 41 : pas de réseau OU latence > 2 s.
          const fallbackExpected =
            !networkAvailable || measuredLatencyMs > NETWORK_LATENCY_FALLBACK_MS;

          // 1) Décision pure d'aiguillage.
          const decision = decideRecognitionSource({
            networkAvailable,
            latencyMs: measuredLatencyMs,
          });
          if (fallbackExpected) {
            expect(decision.source).toBe('local_nlu');
            expect(decision.fellBackToLocal).toBe(true);
          } else {
            expect(decision.source).toBe('backend');
            expect(decision.fellBackToLocal).toBe(false);
          }

          // 2) Aiguillage mesuré de bout en bout.
          const recognizer = new ResilientDraftRecognizer({
            backend: fastBackend,
            network: fakeNetwork({ isConnected: networkAvailable, isWifi }),
            clock: makeClock(measuredLatencyMs),
          });
          const routed = await recognizer.route(transcript);

          // Invariants Property 41 : jamais de « connexion requise », jamais d'interruption.
          expect(routed.connexionRequiseShown).toBe(false);
          expect(routed.interrupted).toBe(false);

          if (fallbackExpected) {
            // Repli effectif sur le Parseur_NLU_Local (brouillon produit hors ligne).
            expect(routed.source).toBe('local_nlu');
            expect(routed.fellBackToLocal).toBe(true);
            expect(routed.recognition).toBeDefined();
          } else {
            // Réseau présent et latence sous le seuil → reconnaissance backend.
            expect(routed.source).toBe('backend');
            expect(routed.fellBackToLocal).toBe(false);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
