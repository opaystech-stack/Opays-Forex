/**
 * @jest-environment node
 *
 * Benchmark d'intégration de synchronisation — tâche 7.10.
 *
 * Feature: mobile-expo-rewrite — couche Data (offline-first strict).
 *
 * **Validates: Requirements 4.10**
 *   « THE App_Mobile SHALL synchroniser 1000 transactions en attente en moins de 30 secondes sur
 *   un réseau 3G. »
 *
 * Conception (design.md § Tests d'intégration & smoke — Performance/RDC) :
 *   benchmark d'intégration — 1000 transactions en attente synchronisées en < 30 s sur réseau 3G
 *   SIMULÉ (réseau bridé).
 *
 * Stratégie de mesure (déterministe et rapide en CI) :
 *   Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 *   vraies transactions, vraies requêtes paramétrées, aucun simulacre de la couche de données.
 *   1000 entrées File_Sync réalistes (ventes) sont enfilées, puis synchronisées via `SyncEngine`.
 *
 *   Le réseau 3G est modélisé par une HORLOGE VIRTUELLE partagée plutôt que par des attentes
 *   réelles : chaque appel `upload` d'un lot ajoute à l'horloge une latence = RTT 3G + (taille du
 *   corps gzip / débit montant 3G). L'ordonnanceur (reprises éventuelles) incrémente la même
 *   horloge. Le budget des 30 s est ainsi validé sur le temps SIMULÉ — réaliste, déterministe, et
 *   sans ralentir la CI. Le test affirme en plus que la latence simulée est NON triviale (> 0),
 *   afin que le budget ne soit pas satisfait de façon vacante.
 *
 * Modèle 3G « Regular » (Chrome DevTools, profil bridé) :
 *   - Débit montant ≈ 250 kbps ≈ 31,25 octets/ms.
 *   - Latence aller-retour (RTT) ≈ 100 ms par requête/lot.
 *   La latence par lot retenue est CONSERVATRICE : elle porte sur le corps NON compressé
 *   (compresseur passe-plat en test), ce qui majore la charge data réelle (gzip ne ferait que
 *   réduire ce temps en production).
 */
import { describe, it, beforeEach, afterEach, expect } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { TenantContext } from './repository';
import { enqueueSyncEntry, type SyncQueueEntry } from './sync-queue';
import {
  SyncEngine,
  type Compressor,
  type NetworkMonitor,
  type NetworkState,
  type Scheduler,
  type SyncBackend,
  type UploadBatch,
  type UploadConfirmation,
} from './sync-engine';

// --------------------------------------------------------------------------------------------
// Constantes du benchmark (Req. 4.10)
// --------------------------------------------------------------------------------------------

/** Nombre de transactions en attente à synchroniser. */
const PENDING_COUNT = 1000;

/** Budget de synchronisation : strictement moins de 30 secondes. */
const BUDGET_MS = 30_000;

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Contexte d'isolation actif. */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

// --------------------------------------------------------------------------------------------
// Modèle de réseau 3G bridé (Regular 3G)
// --------------------------------------------------------------------------------------------

/** Débit montant 3G ≈ 250 kbps ≈ 31,25 octets/ms. */
const THREE_G_UPLINK_BYTES_PER_MS = 31.25;

/** Latence aller-retour 3G par lot ≈ 100 ms. */
const THREE_G_RTT_MS = 100;

/** Latence (ms) pour transmettre `bodyBytes` octets sur le lien montant 3G (RTT + transfert). */
function threeGBatchLatencyMs(bodyBytes: number): number {
  return THREE_G_RTT_MS + bodyBytes / THREE_G_UPLINK_BYTES_PER_MS;
}

/** Horloge virtuelle partagée : accumule le temps SIMULÉ (réseau + reprises), sans attente réelle. */
class VirtualClock {
  elapsedMs = 0;

  advance(ms: number): void {
    this.elapsedMs += ms;
  }
}

// --------------------------------------------------------------------------------------------
// Doubles déterministes des coutures injectables
// --------------------------------------------------------------------------------------------

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Réseau autorisé fixe (connecté, WiFi indifférent). */
function fixedNetwork(state: NetworkState): NetworkMonitor {
  return { getState: async () => state, subscribe: () => () => {} };
}

/** Compresseur passe-plat : le corps reste le JSON brut (latence majorée — modèle conservateur). */
const passthroughCompressor: Compressor = { gzip: async (data) => data };

/** Ordonnanceur simulé : aucune attente réelle, mais le temps de reprise alimente l'horloge. */
function simulatedScheduler(clock: VirtualClock): Scheduler {
  return {
    wait: async (ms: number) => {
      clock.advance(ms);
    },
  };
}

/**
 * Backend 3G simulé : confirme TOUTES les entrées d'un lot et avance l'horloge virtuelle de la
 * latence 3G correspondant à la taille du corps gzip transmis. Le download est vide.
 */
class ThrottledThreeGBackend implements SyncBackend {
  constructor(private readonly clock: VirtualClock) {}

  async upload(
    _ctx: TenantContext,
    batch: UploadBatch,
  ): Promise<readonly UploadConfirmation[]> {
    this.clock.advance(threeGBatchLatencyMs(batch.body.length));
    return batch.entries.map((e) => ({ localId: e.localId, accepted: true }));
  }

  async download(): Promise<readonly never[]> {
    return [];
  }
}

// --------------------------------------------------------------------------------------------
// Fabrique d'entrées File_Sync réalistes (ventes)
// --------------------------------------------------------------------------------------------

/** Construit une entrée `sale` au payload réaliste (montants en unités mineures, ISO 4217). */
function makeSaleEntry(i: number): SyncQueueEntry {
  const payload = JSON.stringify({
    saleId: `sale-${i}`,
    storeId: CTX.storeId,
    items: [
      { sku: `SKU-${i % 200}`, qty: (i % 5) + 1, unitPriceMinor: 150_000 + (i % 1000) },
      { sku: `SKU-${(i + 7) % 200}`, qty: (i % 3) + 1, unitPriceMinor: 89_900 + (i % 500) },
    ],
    totalMinor: 389_900 + (i % 10_000),
    currency: 'CDF',
    createdAt: 1_700_000_000_000 + i,
  });
  return {
    localId: `sale-${i}`,
    kind: 'sale',
    payload,
    attempts: 0,
    status: 'pending',
    tenantId: CTX.tenantId,
    storeId: CTX.storeId,
    createdAt: 1_700_000_000_000 + i,
  };
}

// --------------------------------------------------------------------------------------------
// Benchmark
// --------------------------------------------------------------------------------------------

describe("Benchmark d'intégration de synchronisation — 1000 tx < 30 s sur 3G (tâche 7.10)", () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
  });

  afterEach(async () => {
    await db.close();
  });

  it('synchronise 1000 transactions en attente en moins de 30 s (temps 3G simulé) et vide la File_Sync', async () => {
    // Enfiler 1000 transactions réalistes dans une seule transaction locale (local-write-first).
    await db.transaction(async (tx) => {
      for (let i = 0; i < PENDING_COUNT; i += 1) {
        await enqueueSyncEntry(tx, makeSaleEntry(i));
      }
    });

    const clock = new VirtualClock();
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: false }), // 3G : connecté, non WiFi.
      new ThrottledThreeGBackend(clock),
      passthroughCompressor,
      simulatedScheduler(clock),
      // batchSize par défaut (200) : on valide la configuration de production réelle.
    );

    const report = await engine.run(CTX);

    // Toutes les transactions ont été confirmées par le backend et retirées de la File_Sync.
    expect(report.attempted).toBe(true);
    expect(report.uploaded).toBe(PENDING_COUNT);
    expect(report.errored).toBe(0);
    expect(report.remaining).toBe(0);
    expect(report.status).toBe('synced');

    // La File_Sync est effectivement vide en base (vérification de la couche de données).
    const remaining = await db.transaction((tx) =>
      tx.get<{ n: number }>({ sql: 'SELECT COUNT(*) AS n FROM sync_queue' }),
    );
    expect(Number(remaining?.n ?? -1)).toBe(0);

    // Le modèle 3G a bien imposé une latence NON triviale (le budget n'est pas satisfait à vide).
    expect(clock.elapsedMs).toBeGreaterThan(0);

    // Budget Req. 4.10 : synchronisation en moins de 30 secondes sur 3G simulé.
    expect(clock.elapsedMs).toBeLessThan(BUDGET_MS);
  });
});
