/**
 * @jest-environment node
 *
 * Tests unitaires — File_Sync : `SyncQueueEntry` et enfilage transactionnel (tâche 6.1).
 *
 * Requirements:
 *   - 3.3 : écriture locale AVANT toute tentative réseau.
 *   - 3.4 : opération métier + entrée File_Sync dans une MÊME transaction atomique.
 *   - 3.5 : échec d'écriture ⇒ rollback complet (aucune donnée partielle).
 *   - 3.6 : aucune dépendance réseau bloquante (l'enfilage est purement local).
 *
 * Les tests s'exécutent sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de données.
 *
 * Ce fichier n'implémente AUCUNE propriété de conception numérotée (Property 1..59 — tâches 6.2+).
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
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
import {
  enqueueSyncEntry,
  MAX_SYNC_ATTEMPTS,
  readSyncQueue,
  SqliteSyncEnqueuer,
  SYNC_QUEUE_TABLE,
  type SyncQueueEntry,
} from './sync-queue';

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
// On charge les octets du `.wasm` directement et on les fournit via `wasmBinary`. Cela évite
// toute dépendance au mode de chargement de l'environnement de test (fetch navigateur vs fs Node) :
// l'instanciation WebAssembly se fait depuis le buffer, indépendamment de l'environnement Jest.
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

function freshEntry(overrides: Partial<SyncQueueEntry> = {}): SyncQueueEntry {
  return {
    localId: 'sale-001',
    kind: 'sale',
    payload: JSON.stringify({ totalMinor: 1500, currency: 'CDF' }),
    attempts: 0,
    status: 'pending',
    tenantId: CTX.tenantId,
    storeId: CTX.storeId,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('File_Sync — enqueueSyncEntry (tâche 6.1)', () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
  });

  afterEach(async () => {
    await db.close();
  });

  it('persiste une entrée enfilée et la relit à l’identique (round-trip)', async () => {
    const entry = freshEntry();
    await db.transaction((tx) => enqueueSyncEntry(tx, entry));

    const stored = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      localId: entry.localId,
      kind: entry.kind,
      payload: entry.payload,
      attempts: 0,
      status: 'pending',
      tenantId: entry.tenantId,
      storeId: entry.storeId,
      createdAt: entry.createdAt,
    });
    // Position de file attribuée par la base.
    expect(stored[0]?.id).toBe(1);
  });

  it('attribue des positions de file (id) croissantes et préserve le payload JSON', async () => {
    const a = freshEntry({ localId: 'sale-A' });
    const b = freshEntry({ localId: 'sale-B', kind: 'expense', payload: '{"amountMinor":42,"currency":"USD"}' });
    await db.transaction(async (tx) => {
      await enqueueSyncEntry(tx, a);
      await enqueueSyncEntry(tx, b);
    });

    const stored = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(stored.map((e) => e.localId)).toEqual(['sale-A', 'sale-B']);
    expect(stored.map((e) => e.id)).toEqual([1, 2]);
    expect(JSON.parse(stored[1]!.payload)).toEqual({ amountMinor: 42, currency: 'USD' });
  });

  it('isole les entrées par tenant_id ET store_id (lecture du contexte actif uniquement)', async () => {
    await db.transaction(async (tx) => {
      await enqueueSyncEntry(tx, freshEntry({ localId: 'mine' }));
      await enqueueSyncEntry(tx, freshEntry({ localId: 'autre-store', storeId: 'store-2' }));
      await enqueueSyncEntry(tx, freshEntry({ localId: 'autre-tenant', tenantId: 'boss-2' }));
    });

    const mine = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(mine.map((e) => e.localId)).toEqual(['mine']);
  });

  it('rejette une entrée au kind inconnu sans rien persister', async () => {
    await expect(
      db.transaction((tx) => enqueueSyncEntry(tx, freshEntry({ kind: 'bogus' as never }))),
    ).rejects.toThrow(/kind inconnu/i);

    const stored = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(stored).toHaveLength(0);
  });

  it('rejette un nombre de tentatives hors bornes (0..5)', async () => {
    await expect(
      db.transaction((tx) => enqueueSyncEntry(tx, freshEntry({ attempts: MAX_SYNC_ATTEMPTS + 1 }))),
    ).rejects.toThrow(/attempts/i);
  });

  it('annule l’entrée enfilée si la transaction échoue ensuite (rollback complet — Req. 3.5)', async () => {
    await expect(
      db.transaction(async (tx) => {
        await enqueueSyncEntry(tx, freshEntry({ localId: 'doit-etre-annulee' }));
        // Simule un échec d'une autre écriture de la MÊME transaction.
        throw new Error('échec simulé de l’opération métier');
      }),
    ).rejects.toThrow(/échec simulé/);

    // Aucune donnée partielle : l'entrée enfilée a été annulée avec la transaction.
    const stored = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(stored).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Atomicité « opération métier + entrée File_Sync » via BaseRepository.save + SqliteSyncEnqueuer
// ---------------------------------------------------------------------------------------------

/** Entité métier minimale de test (table créée à la volée pour exercer l'atomicité). */
interface Widget extends TenantScoped {
  readonly id: string;
  readonly label: string;
}

const WIDGET_DEF: RepositoryDefinition<Widget> = {
  tableName: 'widget',
  syncKind: 'sale',
  idOf: (w) => w.id,
  toRow: (w) => ({ id: w.id, label: w.label, tenant_id: w.tenantId, store_id: w.storeId }),
  fromRow: (row) => ({
    id: String(row['id']),
    label: String(row['label']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

describe('File_Sync — atomicité opération + entrée via BaseRepository.save (Req. 3.4)', () => {
  let db: InMemoryLocalDatabase;
  let repo: BaseRepository<Widget>;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    // Table métier de test (DDL sans valeur utilisateur).
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE TABLE IF NOT EXISTS widget (
                id TEXT PRIMARY KEY NOT NULL,
                label TEXT NOT NULL,
                tenant_id TEXT NOT NULL,
                store_id TEXT NOT NULL
              )`,
      }),
    );
    repo = new BaseRepository<Widget>(db, WIDGET_DEF, {
      audit: new SqliteAuditLogWriter(db),
      syncEnqueuer: new SqliteSyncEnqueuer(() => 1_700_000_000_001),
    });
  });

  afterEach(async () => {
    await db.close();
  });

  it('écrit l’entité ET son entrée File_Sync dans la même transaction (attempts=0, pending)', async () => {
    const widget: Widget = { id: 'w-1', label: 'Perles', tenantId: CTX.tenantId, storeId: CTX.storeId };
    await repo.save(CTX, widget);

    const reloaded = await repo.findById(CTX, 'w-1');
    expect(reloaded).toEqual(widget);

    const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      localId: 'w-1',
      kind: 'sale',
      attempts: 0,
      status: 'pending',
      createdAt: 1_700_000_000_001,
    });
    // Le payload est le round-trip JSON de la ligne sérialisée.
    expect(JSON.parse(queue[0]!.payload)).toMatchObject({ id: 'w-1', label: 'Perles' });
  });

  it('n’enfile aucune entrée File_Sync si l’écriture est rejetée (cross-tenant)', async () => {
    const foreign: Widget = { id: 'w-x', label: 'Vol', tenantId: 'boss-2', storeId: CTX.storeId };
    await expect(repo.save(CTX, foreign)).rejects.toThrow();

    const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(queue).toHaveLength(0);
    // L'entité étrangère n'a pas été écrite non plus.
    const rows = await db.transaction((tx) =>
      tx.all({ sql: `SELECT * FROM ${'widget'}` }),
    );
    expect(rows).toHaveLength(0);
  });

  it('l’enfilage est purement local (aucune I/O réseau requise — Req. 3.3/3.6)', async () => {
    // Le seul argument de enqueue est une Transaction SQLite : aucune dépendance réseau possible
    // avant le COMMIT. On le démontre en exécutant l'enfilage hors-ligne (pas de fetch global).
    const originalFetch = (globalThis as { fetch?: unknown }).fetch;
    (globalThis as { fetch?: unknown }).fetch = () => {
      throw new Error('réseau interdit pendant l’enfilage local');
    };
    try {
      await expect(
        repo.save(CTX, { id: 'w-2', label: 'Offline', tenantId: CTX.tenantId, storeId: CTX.storeId }),
      ).resolves.toBeUndefined();
      const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
      expect(queue.map((e) => e.localId)).toContain('w-2');
    } finally {
      (globalThis as { fetch?: unknown }).fetch = originalFetch;
    }
  });
});

// Vérifie que la constante de table est cohérente (garde-fou de refactor).
it('expose le nom de table File_Sync attendu', () => {
  expect(SYNC_QUEUE_TABLE).toBe('sync_queue');
});
