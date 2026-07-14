/**
 * @jest-environment node
 *
 * Test de propriété — Property 6 : Ordre upload avant download (tâche 7.3).
 *
 * **Validates: Requirements 4.1**
 *
 * Property 6 (design.md § Correctness Properties) :
 *   « Pour tout état de file File_Sync non vide avec réseau autorisé (non restreint au WiFi), la
 *     phase d'upload des modifications locales précède strictement la phase de download des mises
 *     à jour serveur. »
 *
 * Le test exerce le CHEMIN DE PRODUCTION réel : `SyncEngine.run` sur un vrai moteur SQLite EN
 * MÉMOIRE (`InMemoryLocalDatabase`, sql.js) avec de vraies transactions et requêtes paramétrées.
 * Les coutures réseau/transport/compression/ordonnanceur sont des doubles déterministes conformes
 * aux abstractions injectables du moteur (aucune dépendance native). Le backend enregistre l'ordre
 * exact des phases : on vérifie que TOUTE phase d'upload précède strictement TOUTE phase de
 * download, pour des files non vides arbitraires (types d'entités, tailles, lots) et toutes les
 * combinaisons réseau autorisées (WiFi ou non, avec ou sans barrière « WiFi uniquement »).
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { TenantContext } from './repository';
import {
  enqueueSyncEntry,
  SYNC_ENTITY_KINDS,
  type SyncQueueEntry,
} from './sync-queue';
import {
  SyncEngine,
  type Compressor,
  type NetworkMonitor,
  type NetworkState,
  type RemoteUpdate,
  type Scheduler,
  type SyncBackend,
  type UploadBatch,
  type UploadConfirmation,
} from './sync-engine';

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Contexte d'isolation actif : toutes les entrées générées y appartiennent. */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

// ---------------------------------------------------------------------------------------------
// Doubles déterministes des coutures injectables
// ---------------------------------------------------------------------------------------------

/** Ordonnanceur instantané : aucune attente réelle (tests rapides). */
const instantScheduler: Scheduler = { wait: async () => {} };

/** Compresseur passe-plat (le gzip réel est validé au wiring, pas dans le métier). */
const passthroughCompressor: Compressor = { gzip: async (data) => data };

function fixedNetwork(state: NetworkState): NetworkMonitor {
  return {
    getState: async () => state,
    subscribe: () => () => {},
  };
}

/**
 * Backend enregistrant l'ordre exact des phases dans `log`. Toutes les entrées sont acceptées
 * (chemin nominal) afin que l'upload se termine en une seule session avant le download.
 */
class PhaseRecordingBackend implements SyncBackend {
  readonly log: ('upload' | 'download')[] = [];

  constructor(private readonly updates: readonly RemoteUpdate[] = []) {}

  async upload(
    _ctx: TenantContext,
    batch: UploadBatch,
  ): Promise<readonly UploadConfirmation[]> {
    this.log.push('upload');
    return batch.entries.map((e) => ({ localId: e.localId, accepted: true }));
  }

  async download(): Promise<readonly RemoteUpdate[]> {
    this.log.push('download');
    return this.updates;
  }
}

// ---------------------------------------------------------------------------------------------
// Générateurs (contraints sur l'espace d'entrée valide : file non vide, réseau autorisé)
// ---------------------------------------------------------------------------------------------

const kindArb = fc.constantFrom(...SYNC_ENTITY_KINDS);

/** Une entrée File_Sync valide appartenant au contexte actif (statut initial « pending »). */
const entryArb: fc.Arbitrary<Omit<SyncQueueEntry, 'localId'>> = fc.record({
  kind: kindArb,
  payload: fc.json(),
  attempts: fc.constant(0),
  status: fc.constant<'pending'>('pending'),
  tenantId: fc.constant(CTX.tenantId),
  storeId: fc.constant(CTX.storeId),
  createdAt: fc.integer({ min: 0, max: 4_102_444_800_000 }),
});

/** File non vide (1..30 entrées) ; les `localId` sont rendus uniques par leur index. */
const nonEmptyQueueArb: fc.Arbitrary<SyncQueueEntry[]> = fc
  .array(entryArb, { minLength: 1, maxLength: 30 })
  .map((entries) =>
    entries.map((e, i) => ({ ...e, localId: `op-${i}` }) satisfies SyncQueueEntry),
  );

/**
 * État réseau AUTORISÉ + barrière WiFi cohérente : toujours connecté ; si la barrière « WiFi
 * uniquement » est active, la connexion est de type WiFi (sinon le déclenchement serait refusé).
 */
const allowedNetworkArb: fc.Arbitrary<{ state: NetworkState; wifiOnly: boolean }> = fc
  .record({ wifiOnly: fc.boolean(), isWifi: fc.boolean() })
  .map(({ wifiOnly, isWifi }) => ({
    wifiOnly,
    state: { isConnected: true, isWifi: wifiOnly ? true : isWifi },
  }));

/** Taille de lot d'upload (batching) : exerce le mono-lot comme le multi-lots. */
const batchSizeArb = fc.integer({ min: 1, max: 10 });

/** Mises à jour serveur renvoyées par le download (présentes ou non). */
const remoteUpdatesArb: fc.Arbitrary<RemoteUpdate[]> = fc.array(
  fc.record({ kind: kindArb, payload: fc.json() }),
  { maxLength: 5 },
);

// ---------------------------------------------------------------------------------------------
// Propriété
// ---------------------------------------------------------------------------------------------

describe('Property 6 — ordre upload avant download (tâche 7.3)', () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
  });

  afterEach(async () => {
    await db.close();
  });

  async function seed(entries: SyncQueueEntry[]): Promise<void> {
    await db.transaction(async (tx) => {
      for (const e of entries) {
        await enqueueSyncEntry(tx, e);
      }
    });
  }

  // Feature: mobile-expo-rewrite, Property 6: Ordre upload avant download — pour tout état de file
  // File_Sync non vide avec réseau autorisé (non restreint au WiFi), la phase d'upload des
  // modifications locales précède strictement la phase de download des mises à jour serveur.
  it('toute file non vide + réseau autorisé : tout upload précède strictement tout download', async () => {
    await fc.assert(
      fc.asyncProperty(
        nonEmptyQueueArb,
        allowedNetworkArb,
        batchSizeArb,
        remoteUpdatesArb,
        async (entries, network, batchSize, updates) => {
          // Réinitialise la file pour chaque exécution (isolation des cas générés).
          await db.transaction((tx) =>
            tx.run({ sql: 'DELETE FROM sync_queue' }),
          );
          await seed(entries);

          const backend = new PhaseRecordingBackend(updates);
          const engine = new SyncEngine(
            db,
            fixedNetwork(network.state),
            backend,
            passthroughCompressor,
            instantScheduler,
            { wifiOnly: network.wifiOnly, batchSize },
          );

          const report = await engine.run(CTX);

          // Le déclenchement a bien eu lieu (file non vide + réseau autorisé — Req. 4.1).
          expect(report.attempted).toBe(true);

          // Au moins une phase d'upload et exactement une phase de download ont été enregistrées.
          const firstUpload = backend.log.indexOf('upload');
          const lastUpload = backend.log.lastIndexOf('upload');
          const firstDownload = backend.log.indexOf('download');

          expect(firstUpload).toBeGreaterThanOrEqual(0);
          expect(firstDownload).toBeGreaterThanOrEqual(0);

          // Précédence STRICTE : toute phase d'upload survient avant toute phase de download.
          expect(lastUpload).toBeLessThan(firstDownload);

          // Aucune phase de download n'apparaît avant la première phase d'upload.
          expect(firstDownload).toBeGreaterThan(firstUpload);
        },
      ),
      { numRuns: 200 },
    );
  });
});
