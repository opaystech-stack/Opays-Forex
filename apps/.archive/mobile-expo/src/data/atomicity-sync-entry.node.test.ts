/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 6.2.
 *
 * Feature: mobile-expo-rewrite, Property 2: Atomicité opération + entrée File_Sync — Pour toute
 * opération métier validée, après la transaction, soit l'opération ET son entrée File_Sync sont
 * toutes deux persistées, soit aucune des deux ne l'est (en cas d'échec, rollback complet sans
 * donnée partielle).
 *
 * **Validates: Requirements 3.4, 3.5, 14.5, 14.8**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de données. L'atomicité est
 * exercée via `BaseRepository.save`, qui écrit l'entité métier PUIS enfile son entrée File_Sync
 * (`SqliteSyncEnqueuer`) dans une seule et même transaction. Pour observer le rollback, on injecte
 * un `SyncEnqueuer` qui échoue APRÈS l'écriture de l'entité : la transaction entière doit alors
 * être annulée (ni l'entité, ni l'entrée File_Sync ne subsistent).
 */
import { describe, it, beforeAll, afterAll, expect } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type Transaction } from './local-database';
import {
  BaseRepository,
  SqliteAuditLogWriter,
  type PendingSyncWrite,
  type RepositoryDefinition,
  type SyncEnqueuer,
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

/** `SyncEnqueuer` qui échoue APRÈS l'écriture de l'entité : force le rollback de la transaction. */
const FAILING_ENQUEUER: SyncEnqueuer = {
  enqueue: async (_tx: Transaction, _write: PendingSyncWrite): Promise<void> => {
    throw new Error('échec simulé de l’enfilage File_Sync');
  },
};

describe('Property 2 — Atomicité opération + entrée File_Sync (tâche 6.2)', () => {
  let db: InMemoryLocalDatabase;
  let okRepo: BaseRepository<Operation>;
  let failRepo: BaseRepository<Operation>;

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
    const audit = new SqliteAuditLogWriter(db);
    okRepo = new BaseRepository<Operation>(db, OPERATION_DEF, {
      audit,
      syncEnqueuer: new SqliteSyncEnqueuer(() => 1_700_000_000_001),
    });
    failRepo = new BaseRepository<Operation>(db, OPERATION_DEF, {
      audit,
      syncEnqueuer: FAILING_ENQUEUER,
    });
  });

  afterAll(async () => {
    await db.close();
  });

  /** Vrai ssi une ligne `operation` d'identifiant `id` est persistée dans le contexte actif. */
  async function operationPersisted(id: string): Promise<boolean> {
    const rows = await db.transaction((tx) =>
      tx.all({
        sql: `SELECT id FROM operation WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [id, CTX.tenantId, CTX.storeId],
      }),
    );
    return rows.length > 0;
  }

  /** Vrai ssi une entrée File_Sync correspond à `localId` dans le contexte actif. */
  async function syncEntryPersisted(localId: string): Promise<boolean> {
    const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
    return queue.some((e) => e.localId === localId);
  }

  it('persiste les DEUX ou AUCUN (rollback complet sur échec, aucune donnée partielle)', async () => {
    let counter = 0;

    await fc.assert(
      fc.asyncProperty(
        // localId unique garanti via un compteur monotone (ids stables entre itérations).
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.integer({ min: 1, max: 999_999_999_999 }),
        fc.boolean(),
        async (label, amountMinor, shouldFail) => {
          const id = `op-${counter++}`;
          const operation: Operation = {
            id,
            label,
            amountMinor,
            tenantId: CTX.tenantId,
            storeId: CTX.storeId,
          };

          if (shouldFail) {
            // L'enfilage échoue après l'écriture de l'entité ⇒ la transaction doit tout annuler.
            await expect(failRepo.save(CTX, operation)).rejects.toThrow();
          } else {
            await expect(okRepo.save(CTX, operation)).resolves.toBeUndefined();
          }

          const hasOperation = await operationPersisted(id);
          const hasSyncEntry = await syncEntryPersisted(id);

          // Invariant d'atomicité : BOTH-or-NEITHER.
          expect(hasOperation).toBe(hasSyncEntry);
          // En cas de succès, les deux sont présents ; en cas d'échec, aucun n'est présent.
          expect(hasOperation).toBe(!shouldFail);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
