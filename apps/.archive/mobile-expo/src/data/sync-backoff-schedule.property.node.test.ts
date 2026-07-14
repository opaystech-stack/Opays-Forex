/**
 * @jest-environment node
 *
 * Test BASÉ SUR LES PROPRIÉTÉS (fast-check) — tâche 7.5.
 *
 * Feature: mobile-expo-rewrite, Property 8: Échéancier de reprise exponentiel borné — pour tout
 * indice de tentative n dans 1..5, le délai de reprise calculé suit l'échéancier exponentiel
 * démarrant à 1 s (délai = 2^(n-1) s) ; aucune 6ᵉ tentative n'est planifiée et, après la 5ᵉ
 * tentative en échec, l'entrée passe à l'état `error` sans perte de payload.
 *
 * **Validates: Requirements 4.3, 4.4**
 *
 * Le test combine les deux facettes de la propriété :
 *   (a) facette domaine pur : `backoffDelayMs(n)` suit 2^(n-1) s sur 1..5 et REJETTE tout indice
 *       hors bornes (aucune 6ᵉ tentative planifiable) ;
 *   (b) facette « moteur » adossée à un vrai SQLite EN MÉMOIRE : un backend qui refuse
 *       systématiquement l'upload provoque exactement 4 attentes de reprise (1, 2, 4, 8 s) puis,
 *       au 5ᵉ échec, l'entrée passe à `error` AVEC son payload intact (aucune perte).
 *
 * fast-check : minimum 100 itérations (numRuns: 120).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { SyncEntityKind, TenantContext } from './repository';
import {
  enqueueSyncEntry,
  MAX_SYNC_ATTEMPTS,
  readSyncQueue,
  SYNC_ENTITY_KINDS,
  SYNC_QUEUE_TABLE,
  type SyncQueueEntry,
} from './sync-queue';
import {
  backoffDelayMs,
  INITIAL_BACKOFF_MS,
  SyncEngine,
  type Compressor,
  type NetworkMonitor,
  type NetworkState,
  type Scheduler,
  type SyncBackend,
  type UploadBatch,
  type UploadConfirmation,
} from './sync-engine';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Réseau toujours autorisé (connecté, WiFi) : la session de sync est bien tentée. */
const onlineNetwork: NetworkMonitor = {
  getState: async (): Promise<NetworkState> => ({ isConnected: true, isWifi: true }),
  subscribe: () => () => {},
};

/** Compresseur passe-plat (le gzip réel relève du wiring, pas du métier). */
const passthroughCompressor: Compressor = { gzip: async (data) => data };

/** Backend qui REFUSE systématiquement chaque entrée (force la reprise jusqu'à épuisement). */
class AlwaysRejectingBackend implements SyncBackend {
  async upload(
    _ctx: TenantContext,
    batch: UploadBatch,
  ): Promise<readonly UploadConfirmation[]> {
    return batch.entries.map((e) => ({ localId: e.localId, accepted: false }));
  }

  async download(): Promise<readonly never[]> {
    return [];
  }
}

let db: InMemoryLocalDatabase;

beforeAll(async () => {
  db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
  await db.open(VALID_KEY);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  // Isolation entre itérations : repartir d'une File_Sync vide (requête paramétrée — Req. 3.7).
  await db.transaction(async (tx) => {
    await tx.run({
      sql: `DELETE FROM ${SYNC_QUEUE_TABLE} WHERE tenant_id = ? AND store_id = ?`,
      params: [CTX.tenantId, CTX.storeId],
    });
  });
});

describe('Property 8 — Échéancier de reprise exponentiel borné (Req. 4.3, 4.4)', () => {
  it('respecte l’échéancier 2^(n-1) s sur 1..5, ne planifie aucune 6ᵉ tentative, et bascule en `error` sans perte de payload', async () => {
    await fc.assert(
      fc.asyncProperty(
        // localId non vide arbitraire et type d'entité arbitraire (la propriété vaut pour tous).
        fc.string({ minLength: 1, maxLength: 24 }).filter((s) => s.trim().length > 0),
        fc.constantFrom<SyncEntityKind>(...(SYNC_ENTITY_KINDS as readonly SyncEntityKind[])),
        // Payload JSON arbitraire : on vérifie qu'il survit intact au passage en `error`.
        fc.json(),
        async (localId, kind, payload) => {
          // ----- (a) Facette domaine pur : échéancier exponentiel borné -----
          for (let n = 1; n <= MAX_SYNC_ATTEMPTS; n += 1) {
            expect(backoffDelayMs(n)).toBe(INITIAL_BACKOFF_MS * 2 ** (n - 1));
          }
          // Démarre bien à 1 s.
          expect(backoffDelayMs(1)).toBe(1_000);
          // Aucune 6ᵉ tentative (ni indice < 1, ni non entier) n'est planifiable.
          expect(() => backoffDelayMs(MAX_SYNC_ATTEMPTS + 1)).toThrow();
          expect(() => backoffDelayMs(0)).toThrow();
          expect(() => backoffDelayMs(1.5)).toThrow();

          // ----- (b) Facette moteur : 5e échec ⇒ `error` sans perte de payload -----
          const seeded: SyncQueueEntry = {
            localId,
            kind,
            payload,
            attempts: 0,
            status: 'pending',
            tenantId: CTX.tenantId,
            storeId: CTX.storeId,
            createdAt: 1_700_000_000_000,
          };
          await db.transaction((tx) => enqueueSyncEntry(tx, seeded));

          const waits: number[] = [];
          const recordingScheduler: Scheduler = {
            wait: async (ms) => {
              waits.push(ms);
            },
          };

          const engine = new SyncEngine(
            db,
            onlineNetwork,
            new AlwaysRejectingBackend(),
            passthroughCompressor,
            recordingScheduler,
          );

          const report = await engine.run(CTX);

          // Exactement 4 reprises planifiées (après les échecs des tentatives 1..4) selon
          // l'échéancier 1, 2, 4, 8 s ; le 5ᵉ échec ne planifie PAS de 6ᵉ tentative.
          expect(waits).toEqual([1_000, 2_000, 4_000, 8_000]);

          // L'entrée a basculé en `error`, à exactement MAX_SYNC_ATTEMPTS tentatives.
          expect(report.errored).toBe(1);
          expect(report.status).toBe('error');
          expect(engine.status()).toBe('error');

          // Sans perte : l'entrée est conservée et son payload est intact (round-trip).
          const remaining = await db.transaction((tx) => readSyncQueue(tx, CTX));
          expect(remaining).toHaveLength(1);
          expect(remaining[0]).toMatchObject({
            localId,
            kind,
            payload,
            status: 'error',
            attempts: MAX_SYNC_ATTEMPTS,
          });

          // Nettoyage pour l'itération suivante (la File_Sync conserve l'entrée en erreur).
          await db.transaction(async (tx) => {
            await tx.run({
              sql: `DELETE FROM ${SYNC_QUEUE_TABLE} WHERE tenant_id = ? AND store_id = ?`,
              params: [CTX.tenantId, CTX.storeId],
            });
          });
        },
      ),
      { numRuns: 120 },
    );
  });
});
