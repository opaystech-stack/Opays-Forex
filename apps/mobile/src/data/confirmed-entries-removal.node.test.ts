/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 7.4.
 *
 * Feature: mobile-expo-rewrite, Property 7: Retrait des entrées confirmées — Pour tout ensemble
 * d'entrées File_Sync avec des résultats de confirmation arbitraires, à l'issue de la session de
 * synchronisation, exactement les entrées confirmées par le backend sont retirées de la file, les
 * autres étant conservées.
 *
 * **Validates: Requirements 4.2**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de la couche de données. Le
 * backend est un double déterministe dont la confirmation par entrée (`accepted`) est pilotée par
 * un ensemble de `localId` générés aléatoirement. Les coutures réseau/compression/ordonnanceur
 * sont des doubles déterministes (ordonnanceur instantané : aucune attente réelle malgré les
 * reprises des entrées non confirmées), conformes aux abstractions injectables du moteur.
 *
 * Note : une entrée NON confirmée est conservée dans la File_Sync (jamais perdue) ; après
 * épuisement des reprises bornées, elle subsiste avec le statut `error`. La propriété vérifie donc
 * que l'ensemble des `localId` restants est exactement le complément des `localId` confirmés.
 */
import { describe, it, beforeEach, afterEach, expect } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { TenantContext } from './repository';
import {
  enqueueSyncEntry,
  readSyncQueue,
  SYNC_ENTITY_KINDS,
  type SyncQueueEntry,
} from './sync-queue';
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

const NUM_RUNS = 200; // ≥ 100 itérations (steering tests PBT).

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Contexte d'isolation actif. */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

// --------------------------------------------------------------------------------------------
// Doubles déterministes des coutures injectables
// --------------------------------------------------------------------------------------------

/** Ordonnanceur instantané : aucune attente réelle malgré les reprises (tests rapides). */
const instantScheduler: Scheduler = { wait: async () => {} };

/** Compresseur passe-plat (le gzip réel est validé au wiring, pas dans le métier). */
const passthroughCompressor: Compressor = { gzip: async (data) => data };

/** Réseau autorisé fixe (connecté). */
function fixedNetwork(state: NetworkState): NetworkMonitor {
  return { getState: async () => state, subscribe: () => () => {} };
}

/**
 * Backend confirmant une entrée si et seulement si son `localId` appartient à l'ensemble fourni.
 * Le prédicat est stable entre tentatives : une entrée non confirmée le reste (⇒ état `error`).
 */
class SetBackend implements SyncBackend {
  constructor(private readonly confirmed: ReadonlySet<string>) {}

  async upload(
    _ctx: TenantContext,
    batch: UploadBatch,
  ): Promise<readonly UploadConfirmation[]> {
    return batch.entries.map((e) => ({
      localId: e.localId,
      accepted: this.confirmed.has(e.localId),
    }));
  }

  async download(): Promise<readonly never[]> {
    return [];
  }
}

describe('Property 7 — Retrait des entrées confirmées (tâche 7.4)', () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 7: Retrait des entrées confirmées
  it('retire exactement les entrées confirmées par le backend, en conservant les autres', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Un ensemble d'entrées : pour chacune, un type et un résultat de confirmation arbitraire.
        fc.array(
          fc.record({
            confirmed: fc.boolean(),
            kind: fc.constantFrom(...SYNC_ENTITY_KINDS),
          }),
          { minLength: 1, maxLength: 25 },
        ),
        async (specs) => {
          // Repartir d'une file vide à chaque itération (indépendance des essais).
          await db.transaction((tx) => tx.run({ sql: 'DELETE FROM sync_queue' }));

          // localId stable et unique par position de file (déterminé par l'index).
          const entries: SyncQueueEntry[] = specs.map((s, i) => ({
            localId: `entry-${i}`,
            kind: s.kind,
            payload: JSON.stringify({ i, kind: s.kind }),
            attempts: 0,
            status: 'pending' as const,
            tenantId: CTX.tenantId,
            storeId: CTX.storeId,
            createdAt: 1_700_000_000_000 + i,
          }));

          const confirmedIds = new Set(
            entries.filter((_, i) => specs[i]!.confirmed).map((e) => e.localId),
          );
          const expectedRemaining = entries
            .filter((e) => !confirmedIds.has(e.localId))
            .map((e) => e.localId)
            .sort();

          await db.transaction(async (tx) => {
            for (const e of entries) {
              await enqueueSyncEntry(tx, e);
            }
          });

          const engine = new SyncEngine(
            db,
            fixedNetwork({ isConnected: true, isWifi: true }),
            new SetBackend(confirmedIds),
            passthroughCompressor,
            instantScheduler,
          );

          const report = await engine.run(CTX);

          // Le rapport reflète exactement le nombre d'entrées confirmées et retirées (Req. 4.2).
          expect(report.uploaded).toBe(confirmedIds.size);

          // La file restante contient EXACTEMENT les entrées non confirmées (les autres conservées).
          const remaining = await db.transaction((tx) => readSyncQueue(tx, CTX));
          const remainingIds = remaining.map((e) => e.localId).sort();
          expect(remainingIds).toEqual(expectedRemaining);

          // Aucune entrée confirmée ne subsiste ; aucune entrée non confirmée n'a été perdue.
          for (const e of remaining) {
            expect(confirmedIds.has(e.localId)).toBe(false);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
