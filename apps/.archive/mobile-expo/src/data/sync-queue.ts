// File_Sync — entrée de file de synchronisation et enfilage transactionnel local-write-first.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
// Requirements:
//   - 3.3 : écrire l'opération en local AVANT toute tentative réseau (et confirmer < 1 s).
//   - 3.4 : ajouter l'opération ET son entrée File_Sync dans une MÊME transaction atomique.
//   - 3.5 : en cas d'échec d'écriture, rollback complet (aucune donnée partielle).
//   - 3.6 : aucune fonctionnalité métier n'affiche « connexion requise » ni d'écran de chargement
//           réseau bloquant.
//
// Conception (design.md § File de synchronisation) :
//   type SyncEntityKind = 'sale' | 'stock_movement' | 'supply' | 'expense'
//     | 'customer' | 'credit' | 'report';
//   type SyncStatus = 'pending' | 'syncing' | 'synced' | 'error';
//   interface SyncQueueEntry {
//     localId; kind; payload; attempts(0..5); status; tenantId; storeId; createdAt(epoch ms);
//   }
//   interface SyncEngine { enqueue(tx, entry): Promise<void>; run(ctx); status(); }
//
// Périmètre de la tâche 6.1 : le MODÈLE `SyncQueueEntry`, la table `sync_queue` (voir `schema.ts`
//   / migration `0002_sync_queue`) et l'ENFILAGE transactionnel. Le moteur de synchronisation
//   complet (`run`, upload avant download, reprise, conflits) relève de la tâche 7.
//
// Local-write-first par construction : l'enfilage n'effectue AUCUNE I/O réseau. Il n'écrit que
//   dans la transaction SQLite fournie. La garantie « écriture locale avant réseau » découle donc
//   du fait que l'unique chemin d'enfilage (cette implémentation) est purement local ; aucune
//   tentative réseau n'est possible avant le COMMIT de la transaction (Req. 3.3, 3.6).
//
// Sécurité SQL (Req. 3.7) : toutes les valeurs sont liées via des placeholders `?` ; aucun texte
//   SQL n'est construit par concaténation de valeurs.

import type { ParameterizedQuery, SqlRow, Transaction } from './local-database';
import type {
  PendingSyncWrite,
  SyncEnqueuer,
  SyncEntityKind,
  TenantContext,
} from './repository';

/** Nom de la table File_Sync (cohérent avec `schema.ts` / migration `0002_sync_queue`). */
export const SYNC_QUEUE_TABLE = 'sync_queue';

/** Nombre maximal de tentatives d'envoi avant l'état `error` (design.md § Moteur de sync). */
export const MAX_SYNC_ATTEMPTS = 5;

/** Statuts d'une entrée File_Sync (indicateur non bloquant — Req. 4.5). */
export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'error';

/** Ensemble fermé des statuts valides (refus par défaut de toute autre valeur). */
export const SYNC_STATUSES: readonly SyncStatus[] = [
  'pending',
  'syncing',
  'synced',
  'error',
];

/** Ensemble fermé des types d'entités synchronisables (parité avec `SyncEntityKind`). */
export const SYNC_ENTITY_KINDS: readonly SyncEntityKind[] = [
  'sale',
  'stock_movement',
  'supply',
  'expense',
  'customer',
  'credit',
  'report',
];

/**
 * Entrée de la File_Sync (design.md § File de synchronisation).
 *
 * Représente une modification locale validée en attente de propagation au backend. Immuable.
 * Le champ `id` est la position de file (surrogate auto-incrémenté) attribuée par la base lors de
 * l'enfilage ; il est absent tant que l'entrée n'est pas persistée (cf. `enqueueSyncEntry`).
 */
export interface SyncQueueEntry {
  /** Position de file monotone attribuée par la base (présent uniquement après persistance). */
  readonly id?: number;
  /** Identifiant local de l'entité métier concernée. */
  readonly localId: string;
  /** Type d'entité synchronisable (priorisation upload — Req. 4.9). */
  readonly kind: SyncEntityKind;
  /** Opération sérialisée en JSON (round-trip — Property 5). */
  readonly payload: string;
  /** Nombre de tentatives d'envoi effectuées (0..5). */
  readonly attempts: number;
  /** État de synchronisation. */
  readonly status: SyncStatus;
  /** tenant_id == Boss_ID. */
  readonly tenantId: string;
  /** store_id == magasin actif. */
  readonly storeId: string;
  /** Horodatage d'enfilage (epoch ms). */
  readonly createdAt: number;
}

/** Fabrique d'horloge injectable (tests déterministes). */
export type Clock = () => number;

// ---------------------------------------------------------------------------------------------
// Validation (refus par défaut, données conformes uniquement)
// ---------------------------------------------------------------------------------------------

function isSyncEntityKind(value: string): value is SyncEntityKind {
  return (SYNC_ENTITY_KINDS as readonly string[]).includes(value);
}

function isSyncStatus(value: string): value is SyncStatus {
  return (SYNC_STATUSES as readonly string[]).includes(value);
}

/**
 * Valide une entrée avant enfilage. Une entrée invalide est rejetée (exception) AVANT toute
 * écriture, ce qui, combiné à la transaction atomique de l'appelant, garantit l'absence de donnée
 * partielle (Req. 3.5).
 */
function assertValidEntry(entry: SyncQueueEntry): void {
  if (!entry.localId) {
    throw new Error('Entrée File_Sync invalide : localId requis.');
  }
  if (!isSyncEntityKind(entry.kind)) {
    throw new Error(`Entrée File_Sync invalide : kind inconnu « ${entry.kind} ».`);
  }
  if (typeof entry.payload !== 'string') {
    throw new Error('Entrée File_Sync invalide : payload doit être une chaîne JSON.');
  }
  if (!Number.isInteger(entry.attempts) || entry.attempts < 0 || entry.attempts > MAX_SYNC_ATTEMPTS) {
    throw new Error(
      `Entrée File_Sync invalide : attempts doit être un entier dans 0..${MAX_SYNC_ATTEMPTS}.`,
    );
  }
  if (!isSyncStatus(entry.status)) {
    throw new Error(`Entrée File_Sync invalide : status inconnu « ${entry.status} ».`);
  }
  if (!entry.tenantId || !entry.storeId) {
    throw new Error('Entrée File_Sync invalide : tenantId et storeId requis.');
  }
  if (!Number.isFinite(entry.createdAt)) {
    throw new Error('Entrée File_Sync invalide : createdAt requis (epoch ms).');
  }
}

// ---------------------------------------------------------------------------------------------
// Enfilage transactionnel
// ---------------------------------------------------------------------------------------------

/**
 * Enfile une entrée File_Sync dans la transaction fournie (100 % paramétré — Req. 3.7).
 *
 * À appeler À L'INTÉRIEUR de la transaction qui écrit l'opération métier, afin de garantir
 * l'atomicité « opération + entrée File_Sync » (Req. 3.4, Property 2) : si la transaction échoue,
 * l'entrée enfilée est annulée avec l'opération (rollback complet, Req. 3.5).
 *
 * N'effectue aucune I/O réseau : l'écriture est purement locale (Req. 3.3, 3.6).
 *
 * @returns la position de file (`id`) attribuée par la base.
 */
export async function enqueueSyncEntry(tx: Transaction, entry: SyncQueueEntry): Promise<number> {
  assertValidEntry(entry);
  const result = await tx.run({
    sql: `INSERT INTO ${SYNC_QUEUE_TABLE}
            (local_id, kind, payload, attempts, status, tenant_id, store_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      entry.localId,
      entry.kind,
      entry.payload,
      entry.attempts,
      entry.status,
      entry.tenantId,
      entry.storeId,
      entry.createdAt,
    ],
  });
  return result.lastInsertRowId;
}

/**
 * Lit les entrées File_Sync du contexte actif (filtrées tenant_id ET store_id), ordonnées par
 * position de file. Utilitaire de lecture (tests d'atomicité, futur moteur de sync). Paramétré.
 */
export async function readSyncQueue(
  tx: Transaction,
  ctx: TenantContext,
): Promise<SyncQueueEntry[]> {
  const rows = await tx.all<SqlRow>(selectByContextQuery(ctx));
  return rows.map(rowToEntry);
}

function selectByContextQuery(ctx: TenantContext): ParameterizedQuery {
  return {
    sql: `SELECT id, local_id, kind, payload, attempts, status, tenant_id, store_id, created_at
          FROM ${SYNC_QUEUE_TABLE}
          WHERE tenant_id = ? AND store_id = ?
          ORDER BY id ASC`,
    params: [ctx.tenantId, ctx.storeId],
  };
}

/** Reconstruit une `SyncQueueEntry` à partir d'une ligne SQL (validation défensive du domaine). */
function rowToEntry(row: SqlRow): SyncQueueEntry {
  const kind = String(row['kind']);
  const status = String(row['status']);
  if (!isSyncEntityKind(kind)) {
    throw new Error(`Ligne File_Sync corrompue : kind inconnu « ${kind} ».`);
  }
  if (!isSyncStatus(status)) {
    throw new Error(`Ligne File_Sync corrompue : status inconnu « ${status} ».`);
  }
  return {
    id: Number(row['id']),
    localId: String(row['local_id']),
    kind,
    payload: String(row['payload']),
    attempts: Number(row['attempts']),
    status,
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    createdAt: Number(row['created_at']),
  };
}

// ---------------------------------------------------------------------------------------------
// SyncEnqueuer concret (couture consommée par `BaseRepository.save`)
// ---------------------------------------------------------------------------------------------

/**
 * Implémentation de la couture `SyncEnqueuer` (déclarée par `repository.ts`).
 *
 * `BaseRepository.save` l'appelle à l'intérieur de SA transaction : l'entité métier et l'entrée
 * File_Sync sont ainsi écrites dans une seule transaction atomique (Req. 3.4, Property 2). Une
 * nouvelle entrée est créée avec `attempts = 0`, `status = 'pending'` et l'horodatage courant.
 */
export class SqliteSyncEnqueuer implements SyncEnqueuer {
  constructor(private readonly now: Clock = () => Date.now()) {}

  async enqueue(tx: Transaction, write: PendingSyncWrite): Promise<void> {
    const entry: SyncQueueEntry = {
      localId: write.localId,
      kind: write.kind,
      payload: write.payload,
      attempts: 0,
      status: 'pending',
      tenantId: write.tenantId,
      storeId: write.storeId,
      createdAt: this.now(),
    };
    await enqueueSyncEntry(tx, entry);
  }
}
