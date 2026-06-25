/**
 * @jest-environment node
 *
 * Tests unitaires — recognizer vocal résilient (couche Data, tâche 24.2).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 15.1 : latence réseau > 2 s → repli automatique sur le Parseur_NLU_Local, sans « connexion
 *            requise » ni interruption.
 *   - 15.2 : absence de réseau → Parseur_NLU_Local, sans « connexion requise ».
 *
 * Les tests de propriété nommés (Property 41–44) relèvent des tâches 24.7–24.10.
 */
import { describe, it, expect } from '@jest/globals';
import {
  NETWORK_LATENCY_FALLBACK_MS,
  ResilientDraftRecognizer,
  decideRecognitionSource,
  type BackendDraftRecognizer,
} from './local-nlu-recognizer';
import type { NetworkMonitor, NetworkState } from './sync-engine';
import type { RawRecognition } from '../domain/voice';

/** Moniteur réseau de test à état fixe. */
function fakeNetwork(state: NetworkState): NetworkMonitor {
  return {
    getState: async () => state,
    subscribe: () => () => undefined,
  };
}

const CONNECTED: NetworkState = { isConnected: true, isWifi: true };
const OFFLINE: NetworkState = { isConnected: false, isWifi: false };

const BACKEND_RECOGNITION: RawRecognition = {
  kind: 'sale',
  fields: { productId: 'p1', qty: 2 },
  confidence: 0.95,
};

/** Backend qui résout immédiatement avec une reconnaissance fixe. */
const fastBackend: BackendDraftRecognizer = {
  recognize: async () => BACKEND_RECOGNITION,
};

describe('decideRecognitionSource — décision pure (Req. 15.1, 15.2)', () => {
  it('utilise le backend quand le réseau est disponible et la latence sous le seuil', () => {
    const decision = decideRecognitionSource({ networkAvailable: true, latencyMs: 500 });
    expect(decision.source).toBe('backend');
    expect(decision.fellBackToLocal).toBe(false);
  });

  it('bascule en local en l’absence de réseau (Req. 15.2)', () => {
    const decision = decideRecognitionSource({ networkAvailable: false, latencyMs: null });
    expect(decision.source).toBe('local_nlu');
    expect(decision.reason).toBe('no_network');
  });

  it('bascule en local quand la latence dépasse 2 s (Req. 15.1)', () => {
    const decision = decideRecognitionSource({
      networkAvailable: true,
      latencyMs: NETWORK_LATENCY_FALLBACK_MS + 1,
    });
    expect(decision.source).toBe('local_nlu');
    expect(decision.reason).toBe('latency_exceeded');
  });

  it('bascule en local quand la latence est inconnue malgré un réseau présent', () => {
    const decision = decideRecognitionSource({ networkAvailable: true, latencyMs: null });
    expect(decision.source).toBe('local_nlu');
  });

  it('reste sur le backend pile au seuil (latence == 2 s)', () => {
    const decision = decideRecognitionSource({
      networkAvailable: true,
      latencyMs: NETWORK_LATENCY_FALLBACK_MS,
    });
    expect(decision.source).toBe('backend');
  });
});

describe('ResilientDraftRecognizer.route — aiguillage mesuré (Req. 15.1, 15.2)', () => {
  it('utilise le backend quand il répond sous le budget de latence', async () => {
    let now = 1000;
    const recognizer = new ResilientDraftRecognizer({
      backend: fastBackend,
      network: fakeNetwork(CONNECTED),
      clock: () => now,
    });
    const routed = await recognizer.route('vends 2 sacs');
    now += 200; // latence simulée mesurée par l'horloge injectée
    expect(routed.source).toBe('backend');
    expect(routed.fellBackToLocal).toBe(false);
    expect(routed.connexionRequiseShown).toBe(false);
    expect(routed.interrupted).toBe(false);
    // La reconnaissance backend est mémoïsée pour la couture sync du gatekeeper.
    expect(recognizer.recognize('vends 2 sacs', 'backend')).toEqual(BACKEND_RECOGNITION);
  });

  it('bascule sur le Parseur_NLU_Local hors réseau (Req. 15.2), sans « connexion requise »', async () => {
    const recognizer = new ResilientDraftRecognizer({
      backend: fastBackend,
      network: fakeNetwork(OFFLINE),
    });
    const routed = await recognizer.route('vends 2 sacs');
    expect(routed.source).toBe('local_nlu');
    expect(routed.reason).toBe('no_network');
    expect(routed.fellBackToLocal).toBe(true);
    expect(routed.connexionRequiseShown).toBe(false);
    expect(routed.recognition.kind).toBe('sale');
    expect(routed.latencyMs).toBeNull();
  });

  it('bascule en local quand le backend dépasse le budget de latence (Req. 15.1)', async () => {
    const slowBackend: BackendDraftRecognizer = {
      recognize: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(BACKEND_RECOGNITION), 50);
        }),
    };
    const recognizer = new ResilientDraftRecognizer({
      backend: slowBackend,
      network: fakeNetwork(CONNECTED),
      latencyBudgetMs: 5, // budget très court pour forcer le dépassement
    });
    const routed = await recognizer.route('vends 2 sacs');
    expect(routed.source).toBe('local_nlu');
    expect(routed.reason).toBe('latency_exceeded');
    expect(routed.connexionRequiseShown).toBe(false);
    expect(routed.interrupted).toBe(false);
  });

  it('bascule en local quand le backend échoue', async () => {
    const failingBackend: BackendDraftRecognizer = {
      recognize: async () => {
        throw new Error('réseau coupé');
      },
    };
    const recognizer = new ResilientDraftRecognizer({
      backend: failingBackend,
      network: fakeNetwork(CONNECTED),
    });
    const routed = await recognizer.route('dépense 5000 francs transport');
    expect(routed.source).toBe('local_nlu');
    expect(routed.reason).toBe('backend_error');
    expect(routed.recognition.kind).toBe('expense');
  });

  it('recognize("local_nlu") exécute le Parseur_NLU_Local sans réseau', () => {
    const recognizer = new ResilientDraftRecognizer({
      backend: fastBackend,
      network: fakeNetwork(OFFLINE),
    });
    const recognition = recognizer.recognize('vends 2 sacs', 'local_nlu');
    expect(recognition.kind).toBe('sale');
    expect(recognition.fields['qty']).toBe(2);
  });

  it('recognize("backend") sans route() préalable lève une erreur explicite', () => {
    const recognizer = new ResilientDraftRecognizer({
      backend: fastBackend,
      network: fakeNetwork(CONNECTED),
    });
    expect(() => recognizer.recognize('vends 2 sacs', 'backend')).toThrow();
  });
});
