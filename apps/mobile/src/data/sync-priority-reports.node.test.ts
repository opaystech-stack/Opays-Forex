/**
 * @jest-environment node
 *
 * Test de propriété — Property 9 : Priorité ventes/stock sur rapports (tâche 7.6).
 *
 * **Validates: Requirements 4.9**
 *
 * Property 9 (design.md § Correctness Properties) :
 *   « Pour toute file `File_Sync`, toutes les entrées de type `sale` et `stock_movement` sont
 *     traitées avant toute entrée de type `report`. »
 *
 * Le test exerce le CHEMIN DE PRODUCTION réel : on enfile une file `File_Sync` arbitraire (mélange
 * de tous les `kind`, y compris `sale`, `stock_movement` et `report`) dans un vrai moteur SQLite
 * EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js), puis on déclenche `SyncEngine.run`. Le backend
 * (double déterministe injecté) enregistre l'ORDRE EFFECTIF de traitement des entrées au fil des
 * lots d'upload. On vérifie alors que, dans la séquence traitée, la dernière vente / mouvement de
 * stock précède strictement le premier rapport.
 *
 * On fait volontairement VARIER la taille de lot (`batchSize`), y compris des lots de taille 1, afin
 * d'exercer le batching multi-lots : la priorisation doit tenir à travers les frontières de lots.
 * Le compresseur et l'ordonnanceur sont des doubles passe-plat / instantanés ; toutes les entrées
 * sont confirmées (aucune reprise), si bien que l'ordre observé reflète purement la priorisation.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { SyncEntityKind, TenantContext } from './repository';
import {
  enqueueSyncEntry,
  SYNC_ENTITY_KINDS,
  SYNC_QUEUE_TABLE,
  type SyncQueueEntry,
} from './sync-queue';
import {
  SyncEngine,
  type Compressor,
  type NetworkMonitor,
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

/** Réseau toujours autorisé : la session de synchronisation peut s'exécuter. */
const onlineNetwork: NetworkMonitor = {
  getState: async () => ({ isConnected: true, isWifi: true }),
  subscribe: () => () => {},
};

/** Compresseur passe-plat (le gzip réel est validé au wiring, pas dans le métier). */
const passthroughCompressor: Compressor = { gzip: async (data) => data };

/** Ordonnanceur instantané : aucune attente réelle (toutes les entrées sont confirmées). */
const instantScheduler: Scheduler = { wait: async () => {} };

/**
 * Backend qui CONFIRME tout et enregistre l'ordre effectif de traitement des `kind` au fil des
 * lots d'upload. La concaténation des lots reflète l'ordre dans lequel le moteur traite la file.
 */
class OrderRecordingBackend implements SyncBackend {
  readonly processedKinds: SyncEntityKind[] = [];

  async upload(_ctx: TenantContext, batch: UploadBatch): Promise<readonly UploadConfirmation[]> {
    for (const e of batch.entries) {
      this.processedKinds.push(e.kind);
    }
    return batch.entries.map((e) => ({ localId: e.localId, accepted: true }));
  }

  async download(): Promise<readonly never[]> {
    return [];
  }
}

const PRIORITY_KINDS: readonly SyncEntityKind[] = ['sale', 'stock_movement'];

const kindArb = fc.constantFrom(...SYNC_ENTITY_KINDS);
/** File arbitraire (mélange de tous les `kind`), de taille variable y compris vide. */
const queueArb = fc.array(kindArb, { minLength: 0, maxLength: 40 });
/** Taille de lot variable (1 inclus) pour exercer le batching multi-lots. */
const batchSizeArb = fc.integer({ min: 1, max: 8 });

describe('Property 9 — priorité ventes/stock sur rapports (tâche 7.6)', () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 9: Priorité ventes/stock sur rapports — pour toute file
  // File_Sync, toutes les entrées de type `sale` et `stock_movement` sont traitées avant toute
  // entrée de type `report`.
  it('toute File_Sync : ventes/mouvements de stock traités avant tout rapport', async () => {
    await fc.assert(
      fc.asyncProperty(queueArb, batchSizeArb, async (kinds, batchSize) => {
        // Repartir d'une file propre à chaque itération (ordre de traitement déterministe).
        await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${SYNC_QUEUE_TABLE}` }));

        // Enfiler la file arbitraire dans l'ordre FIFO (position de file = ordre d'insertion).
        await db.transaction(async (tx) => {
          for (let i = 0; i < kinds.length; i += 1) {
            const e: SyncQueueEntry = {
              localId: `e-${i}`,
              kind: kinds[i]!,
              payload: JSON.stringify({ i }),
              attempts: 0,
              status: 'pending',
              tenantId: CTX.tenantId,
              storeId: CTX.storeId,
              createdAt: 1_700_000_000_000 + i,
            };
            await enqueueSyncEntry(tx, e);
          }
        });

        const backend = new OrderRecordingBackend();
        const engine = new SyncEngine(
          db,
          onlineNetwork,
          backend,
          passthroughCompressor,
          instantScheduler,
          { batchSize },
        );

        await engine.run(CTX);

        // Toutes les entrées ont été traitées exactement une fois (aucune perte ni doublon).
        expect(backend.processedKinds).toHaveLength(kinds.length);

        const processed = backend.processedKinds;
        const lastPriorityIndex = processed.reduce(
          (acc, kind, idx) => (PRIORITY_KINDS.includes(kind) ? idx : acc),
          -1,
        );
        const firstReportIndex = processed.indexOf('report');

        // Invariant Property 9 : si des ventes/stock ET des rapports coexistent, la dernière
        // vente/mouvement de stock est traitée STRICTEMENT avant le premier rapport.
        if (lastPriorityIndex !== -1 && firstReportIndex !== -1) {
          expect(lastPriorityIndex).toBeLessThan(firstReportIndex);
        }

        // Formulation équivalente et exhaustive : aucun rapport n'est traité avant une
        // vente/mouvement de stock encore à venir dans la séquence.
        for (let i = 0; i < processed.length; i += 1) {
          if (processed[i] === 'report') {
            for (let j = i + 1; j < processed.length; j += 1) {
              expect(PRIORITY_KINDS.includes(processed[j]!)).toBe(false);
            }
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
