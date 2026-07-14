/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 6.4.
 *
 * Feature: mobile-expo-rewrite, Property 4: Écriture locale avant toute tentative réseau — Pour
 * toute opération métier validée, aucune tentative d'appel réseau n'a lieu avant la confirmation
 * (commit) de l'écriture locale.
 *
 * **Validates: Requirements 3.3**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de données. Le chemin
 * d'écriture local-write-first est exercé via `BaseRepository.save`, qui écrit l'entité métier
 * PUIS enfile son entrée File_Sync (`SqliteSyncEnqueuer`) dans une seule et même transaction.
 *
 * Pour observer l'ordre « écriture locale (commit) → réseau », on instrumente une COUTURE RÉSEAU :
 *   - le `global.fetch` global est remplacé par un espion qui journalise chaque tentative ;
 *   - une horloge logique monotone partagée estampille deux familles d'événements : le COMMIT de
 *     l'écriture locale (résolution de `save`) et chaque TENTATIVE réseau (appel de `fetch`).
 * La propriété testée : pour toute opération validée, (a) aucune tentative réseau n'est émise
 * pendant le chemin d'écriture locale (donc avant le commit), et (b) lorsqu'une synchronisation
 * opportuniste suit, son horodatage est STRICTEMENT postérieur au commit local.
 */
import { describe, it, beforeAll, afterAll, beforeEach, afterEach, expect } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import {
  BaseRepository,
  SqliteAuditLogWriter,
  type RepositoryDefinition,
  type TenantContext,
  type TenantScoped,
} from './repository';
import { readSyncQueue, SqliteSyncEnqueuer } from './sync-queue';

const NUM_RUNS = 200; // ≥ 100 itérations (steering tests PBT).

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Contexte d'isolation actif (l'isolation cross-tenant est couverte par d'autres propriétés). */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

/** Opération métier minimale et représentative (montant entier en unités mineures — OHADA). */
interface Operation extends TenantScoped {
  readonly id: string;
  readonly label: string;
  readonly amountMinor: number;
}

const OPERATION_DEF: RepositoryDefinition<Operation> = {
  tableName: 'operation',
  syncKind: 'sale',
  idOf: (o) => o.id,
  toRow: (o) => ({
    id: o.id,
    label: o.label,
    amount_minor: o.amountMinor,
    tenant_id: o.tenantId,
    store_id: o.storeId,
  }),
  fromRow: (row) => ({
    id: String(row['id']),
    label: String(row['label']),
    amountMinor: Number(row['amount_minor']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

/** Horloge logique monotone : chaque événement reçoit un rang strictement croissant. */
let logicalClock = 0;
const nextTick = (): number => ++logicalClock;

/** Journal ordonné des tentatives réseau observées via la couture `fetch`. */
let networkAttempts: number[] = [];

/** Sauvegarde du `fetch` d'origine pour restauration après les tests. */
const originalFetch = (globalThis as { fetch?: unknown }).fetch;

/**
 * Couture réseau : `global.fetch` est remplacé par un espion qui journalise chaque tentative
 * (horodatage logique) avant de résoudre. AUCUN appel ne doit survenir pendant le chemin
 * d'écriture locale (Property 4).
 */
function installNetworkSeam(): void {
  (globalThis as { fetch: unknown }).fetch = async (): Promise<unknown> => {
    networkAttempts.push(nextTick());
    return { ok: true, status: 200 };
  };
}

describe('Property 4 — Écriture locale avant toute tentative réseau (tâche 6.4)', () => {
  let db: InMemoryLocalDatabase;
  let repo: BaseRepository<Operation>;

  beforeAll(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    // Table métier de test (DDL sans valeur utilisateur).
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE TABLE IF NOT EXISTS operation (
                id TEXT PRIMARY KEY NOT NULL,
                label TEXT NOT NULL,
                amount_minor INTEGER NOT NULL,
                tenant_id TEXT NOT NULL,
                store_id TEXT NOT NULL
              )`,
      }),
    );
    repo = new BaseRepository<Operation>(db, OPERATION_DEF, {
      audit: new SqliteAuditLogWriter(db),
      syncEnqueuer: new SqliteSyncEnqueuer(() => 1_700_000_000_002),
    });
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(() => {
    logicalClock = 0;
    networkAttempts = [];
    installNetworkSeam();
  });

  afterEach(() => {
    (globalThis as { fetch?: unknown }).fetch = originalFetch;
  });

  /** Vrai ssi l'entité ET son entrée File_Sync sont bien persistées localement (commit effectif). */
  async function localWriteCommitted(id: string): Promise<boolean> {
    const entity = await repo.findById(CTX, id);
    const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
    return entity !== null && queue.some((e) => e.localId === id);
  }

  it('n’émet aucune tentative réseau avant le commit de l’écriture locale', async () => {
    let counter = 0;

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.integer({ min: 1, max: 999_999_999_999 }),
        // Modélise une synchronisation opportuniste APRÈS commit (réseau disponible ou non).
        fc.boolean(),
        async (label, amountMinor, syncAfterCommit) => {
          // Isole chaque itération fast-check : horloge logique et journal réseau remis à zéro
          // (sinon les tentatives réseau d'itérations précédentes fausseraient l'ordre observé).
          logicalClock = 0;
          networkAttempts = [];

          const id = `op-${counter++}`;
          const operation: Operation = {
            id,
            label,
            amountMinor,
            tenantId: CTX.tenantId,
            storeId: CTX.storeId,
          };

          const attemptsBeforeSave = networkAttempts.length;

          // Écriture locale (transaction atomique entité + entrée File_Sync).
          await repo.save(CTX, operation);

          // (a) Aucune tentative réseau n'a eu lieu pendant le chemin d'écriture locale :
          //     local-write-first par construction (Req. 3.3).
          expect(networkAttempts.length).toBe(attemptsBeforeSave);

          // Le commit est confirmé : l'entité et son entrée File_Sync sont persistées.
          expect(await localWriteCommitted(id)).toBe(true);

          // Horodatage logique du commit (postérieur à toute tentative réseau éventuelle... mais
          // il ne doit y en avoir aucune jusqu'ici).
          const commitTick = nextTick();

          // Synchronisation opportuniste éventuelle APRÈS le commit (couture réseau).
          if (syncAfterCommit) {
            await (globalThis.fetch as unknown as () => Promise<unknown>)();
          }

          // (b) Toute tentative réseau observée est STRICTEMENT postérieure au commit local.
          for (const attemptTick of networkAttempts) {
            expect(attemptTick).toBeGreaterThan(commitTick);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
