/**
 * @jest-environment node
 *
 * Tests unitaires — Moteur de synchronisation bidirectionnelle (tâche 7.1).
 *
 * Requirements:
 *   - 4.1 : déclenchement (réseau autorisé + File_Sync non vide) ⇒ UPLOAD avant DOWNLOAD.
 *   - 4.2 : retrait des entrées confirmées dans la même session.
 *   - 4.3 : reprise bornée à 5 tentatives, backoff exponentiel 1→16 s.
 *   - 4.4 : au-delà du maximum, état `error` SANS perte + alerte utilisateur.
 *   - 4.5 : indicateur de statut non bloquant { synced, pending, syncing, error }.
 *   - 4.9 : ventes/mouvements de stock traités AVANT les rapports.
 *
 * Les tests s'exécutent sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de la couche de données.
 * Les coutures réseau/transport/compression/ordonnanceur sont des doubles déterministes, conformes
 * aux abstractions injectables du moteur (aucune dépendance native).
 *
 * Ce fichier n'implémente AUCUNE propriété de conception numérotée (Property 6..12 — tâches 7.3+).
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import type { TenantContext } from './repository';
import {
  enqueueSyncEntry,
  MAX_SYNC_ATTEMPTS,
  readSyncQueue,
  type SyncQueueEntry,
} from './sync-queue';
import {
  backoffDelayMs,
  INITIAL_BACKOFF_MS,
  prioritizeForUpload,
  syncPriority,
  SyncEngine,
  type Compressor,
  type NetworkMonitor,
  type NetworkState,
  type RemoteUpdate,
  type Scheduler,
  type SyncAlertSink,
  type SyncBackend,
  type SyncErrorAlert,
  type UploadBatch,
  type UploadConfirmation,
} from './sync-engine';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

// --------------------------------------------------------------------------------------------
// Doubles déterministes des coutures injectables
// --------------------------------------------------------------------------------------------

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

/** Backend enregistrant l'ordre des phases (upload/download) et confirmant selon un prédicat. */
class RecordingBackend implements SyncBackend {
  readonly log: string[] = [];
  readonly uploadedBatches: UploadBatch[] = [];

  constructor(
    private readonly accept: (entryLocalId: string) => boolean = () => true,
    private readonly updates: readonly RemoteUpdate[] = [],
  ) {}

  async upload(
    _ctx: TenantContext,
    batch: UploadBatch,
  ): Promise<readonly UploadConfirmation[]> {
    this.log.push('upload');
    this.uploadedBatches.push(batch);
    return batch.entries.map((e) => ({ localId: e.localId, accepted: this.accept(e.localId) }));
  }

  async download(): Promise<readonly RemoteUpdate[]> {
    this.log.push('download');
    return this.updates;
  }
}

function entry(overrides: Partial<SyncQueueEntry> = {}): SyncQueueEntry {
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

// --------------------------------------------------------------------------------------------
// Fonctions pures — backoff & priorisation
// --------------------------------------------------------------------------------------------

describe('SyncEngine — backoff exponentiel borné (Req. 4.3, 4.4)', () => {
  it('suit l’échéancier 1, 2, 4, 8, 16 s pour les tentatives 1..5', () => {
    expect([1, 2, 3, 4, 5].map(backoffDelayMs)).toEqual([1000, 2000, 4000, 8000, 16000]);
    expect(backoffDelayMs(1)).toBe(INITIAL_BACKOFF_MS);
  });

  it('refuse toute tentative hors de 1..MAX (aucune 6ᵉ tentative planifiée)', () => {
    expect(() => backoffDelayMs(0)).toThrow();
    expect(() => backoffDelayMs(MAX_SYNC_ATTEMPTS + 1)).toThrow();
    expect(() => backoffDelayMs(1.5)).toThrow();
  });
});

describe('SyncEngine — priorisation upload (Req. 4.9)', () => {
  it('classe ventes/stock (0) avant divers (1) avant rapports (2)', () => {
    expect(syncPriority('sale')).toBe(0);
    expect(syncPriority('stock_movement')).toBe(0);
    expect(syncPriority('expense')).toBe(1);
    expect(syncPriority('report')).toBe(2);
  });

  it('trie de façon stable par (priorité, position de file)', () => {
    const entries: SyncQueueEntry[] = [
      entry({ id: 1, localId: 'report-1', kind: 'report' }),
      entry({ id: 2, localId: 'sale-1', kind: 'sale' }),
      entry({ id: 3, localId: 'expense-1', kind: 'expense' }),
      entry({ id: 4, localId: 'stock-1', kind: 'stock_movement' }),
      entry({ id: 5, localId: 'sale-2', kind: 'sale' }),
    ];
    expect(prioritizeForUpload(entries).map((e) => e.localId)).toEqual([
      'sale-1',
      'stock-1',
      'sale-2',
      'expense-1',
      'report-1',
    ]);
  });
});

// --------------------------------------------------------------------------------------------
// Comportement du moteur (run) sur un vrai SQLite en mémoire
// --------------------------------------------------------------------------------------------

describe('SyncEngine — session de synchronisation (run)', () => {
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

  it('ne tente rien hors réseau et expose le statut « pending » si la file n’est pas vide', async () => {
    await seed([entry()]);
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: false, isWifi: false }),
      new RecordingBackend(),
      passthroughCompressor,
      instantScheduler,
    );

    const report = await engine.run(CTX);
    expect(report.attempted).toBe(false);
    expect(report.status).toBe('pending');
    expect(engine.status()).toBe('pending');
  });

  it('ne tente rien si la File_Sync est vide et expose « synced »', async () => {
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      new RecordingBackend(),
      passthroughCompressor,
      instantScheduler,
    );
    const report = await engine.run(CTX);
    expect(report.attempted).toBe(false);
    expect(report.status).toBe('synced');
  });

  it('uploade AVANT de télécharger et retire les entrées confirmées (Req. 4.1, 4.2)', async () => {
    await seed([entry({ localId: 'sale-A' }), entry({ localId: 'sale-B' })]);
    const backend = new RecordingBackend(() => true);
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      backend,
      passthroughCompressor,
      instantScheduler,
    );

    const report = await engine.run(CTX);

    expect(backend.log).toEqual(['upload', 'download']);
    expect(report.attempted).toBe(true);
    expect(report.uploaded).toBe(2);
    expect(report.remaining).toBe(0);
    expect(report.status).toBe('synced');

    const remaining = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(remaining).toHaveLength(0);
  });

  it('compresse un lot en gzip et y inclut les entrées priorisées (Req. 4.9, batching+gzip)', async () => {
    await seed([
      entry({ localId: 'report-1', kind: 'report' }),
      entry({ localId: 'sale-1', kind: 'sale' }),
      entry({ localId: 'stock-1', kind: 'stock_movement' }),
    ]);
    const backend = new RecordingBackend(() => true);
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      backend,
      passthroughCompressor,
      instantScheduler,
    );

    await engine.run(CTX);

    expect(backend.uploadedBatches).toHaveLength(1);
    const batch = backend.uploadedBatches[0]!;
    expect(batch.encoding).toBe('gzip');
    expect(batch.body).toBeInstanceOf(Uint8Array);
    // Ventes/stock traités avant les rapports.
    expect(batch.entries.map((e) => e.localId)).toEqual(['sale-1', 'stock-1', 'report-1']);
  });

  it('conserve les entrées rejetées et ne retire que les confirmées (Req. 4.2)', async () => {
    await seed([entry({ localId: 'ok' }), entry({ localId: 'ko' })]);
    // « ko » échoue à chaque tentative : il finira en erreur, « ok » est retiré.
    const backend = new RecordingBackend((id) => id === 'ok');
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      backend,
      passthroughCompressor,
      instantScheduler,
    );

    const report = await engine.run(CTX);
    expect(report.uploaded).toBe(1);
    expect(report.errored).toBe(1);

    const remaining = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ localId: 'ko', status: 'error', attempts: MAX_SYNC_ATTEMPTS });
  });

  it('passe une entrée en erreur après 5 échecs SANS perte et alerte l’utilisateur (Req. 4.4, 4.5)', async () => {
    await seed([entry({ localId: 'flaky' })]);
    const alerts: SyncErrorAlert[] = [];
    const alertSink: SyncAlertSink = { alertSyncError: (a) => void alerts.push(a) };
    const waits: number[] = [];
    const recordingScheduler: Scheduler = { wait: async (ms) => void waits.push(ms) };

    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      new RecordingBackend(() => false),
      passthroughCompressor,
      recordingScheduler,
      { alertSink },
    );

    const report = await engine.run(CTX);

    expect(report.errored).toBe(1);
    expect(report.status).toBe('error');
    expect(engine.status()).toBe('error');

    // Reprise exponentielle bornée : 4 attentes (après tentatives 1..4), 5ᵉ échec ⇒ erreur.
    expect(waits).toEqual([1000, 2000, 4000, 8000]);

    // Alerte émise, entrée conservée sans perte.
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.type).toBe('sync_error');
    expect(alerts[0]?.entries).toEqual([{ localId: 'flaky', kind: 'sale' }]);

    const remaining = await db.transaction((tx) => readSyncQueue(tx, CTX));
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ localId: 'flaky', status: 'error' });
  });

  it('respecte la barrière « sync uniquement sur WiFi » (Req. 4.1)', async () => {
    await seed([entry()]);
    const backend = new RecordingBackend(() => true);
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: false }),
      backend,
      passthroughCompressor,
      instantScheduler,
      { wifiOnly: true },
    );

    const report = await engine.run(CTX);
    expect(report.attempted).toBe(false);
    expect(backend.log).toEqual([]); // aucune tentative réseau
    expect(report.status).toBe('pending');
  });

  it('télécharge les mises à jour serveur après l’upload (download après upload)', async () => {
    await seed([entry({ localId: 'sale-A' })]);
    const updates: RemoteUpdate[] = [{ kind: 'sale', payload: '{"id":"remote-1"}' }];
    const backend = new RecordingBackend(() => true, updates);
    const engine = new SyncEngine(
      db,
      fixedNetwork({ isConnected: true, isWifi: true }),
      backend,
      passthroughCompressor,
      instantScheduler,
    );

    const report = await engine.run(CTX);
    expect(backend.log).toEqual(['upload', 'download']);
    expect(report.downloaded).toBe(1);
  });
});
