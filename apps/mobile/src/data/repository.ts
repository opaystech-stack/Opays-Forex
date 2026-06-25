// Contexte multi-tenant + dépôt générique appliquant l'isolation par construction.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
// Requirements:
//   - 7.1 : filtrer toute donnée par tenant_id (== Boss_ID) ET store_id (== magasin actif).
//   - 7.3 : exclure de toute lecture/requête une donnée ne correspondant pas au double contexte.
//   - 7.4 : rejeter toute opération ciblant un tenant_id/store_id étranger, sans aucune mutation,
//           et enregistrer une entrée d'audit (utilisateur, fonction, magasin, horodatage).
//
// Propriétés de conception couvertes par cette implémentation :
//   - Property 17 (isolation multi-tenant double niveau) : `findAll`/`findById` filtrent par
//     `tenant_id` ET `store_id` (clause SQL paramétrée) puis re-vérifient chaque ligne via une
//     garde de requête défensive.
//   - Property 18 (rejet d'accès cross-tenant + audit) : `save` rejette toute entité dont le
//     tenant_id/store_id diffère du contexte actif AVANT toute écriture, et journalise une
//     tentative d'accès cross-tenant.
//
// Conception (design.md § Couche Data) :
//   interface Repository<T extends TenantScoped> {
//     findAll(ctx): Promise<T[]>;
//     findById(ctx, id): Promise<T | null>;
//     save(ctx, entity): Promise<void>;   // entité + entrée File_Sync dans UNE transaction
//   }
//
// Sécurité SQL (Req. 3.7) : toutes les VALEURS passent par des placeholders `?` (jamais de
//   concaténation). Seuls des IDENTIFIANTS contrôlés par le développeur (nom de table, noms de
//   colonnes définis dans la `RepositoryDefinition`) apparaissent dans le texte SQL, et ils sont
//   validés contre une expression régulière stricte d'identifiant SQL.
//
// Câblage File_Sync : `save` est conçu pour écrire l'entité ET enfiler son entrée `File_Sync`
//   dans la MÊME transaction. L'enfilage réel est la tâche 6.1 : on laisse ici une couture
//   (`SyncEnqueuer`) optionnelle, appelée à l'intérieur de la transaction si elle est fournie.

import type {
  LocalDatabase,
  ParameterizedQuery,
  SqlBindValue,
  SqlRow,
  Transaction,
} from './local-database';

// ---------------------------------------------------------------------------------------------
// Contexte d'isolation et contrat de dépôt (design.md § Couche Data / Data Models)
// ---------------------------------------------------------------------------------------------

/** Contexte d'isolation injecté dans CHAQUE lecture/écriture du dépôt. */
export interface TenantContext {
  /** tenant_id == Boss_ID de l'utilisateur authentifié. */
  readonly tenantId: string;
  /** store_id == identifiant du magasin actif. */
  readonly storeId: string;
}

/** Toute entité persistée porte son tenant_id et son store_id (isolation double niveau). */
export interface TenantScoped {
  readonly tenantId: string;
  readonly storeId: string;
}

/** Dépôt générique appliquant l'isolation multi-tenant par construction. */
export interface Repository<T extends TenantScoped> {
  /** Toutes les entités du contexte actif (filtrées tenant_id ET store_id). */
  findAll(ctx: TenantContext): Promise<T[]>;
  /** L'entité d'identifiant `id` du contexte actif, ou `null` si absente/hors contexte. */
  findById(ctx: TenantContext, id: string): Promise<T | null>;
  /** Écrit l'entité (et, à terme, son entrée File_Sync) dans une seule transaction atomique. */
  save(ctx: TenantContext, entity: T): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Audit log (Req. 7.4, 8.4 ; design.md § Data Models — AuditLogEntry)
// ---------------------------------------------------------------------------------------------

/** Résultat journalisé d'une tentative d'accès refusée. */
export type AuditOutcome = 'denied_rbac' | 'cross_tenant_attempt';

/**
 * Entrée d'audit immuable : qui (userId), quoi (fn), où (storeId/tenantId), quand (at), issue.
 * (Reprend `AuditLogEntry` de design.md.)
 */
export interface AuditLogEntry extends TenantScoped {
  readonly id: string;
  readonly userId: string;
  readonly fn: string;
  readonly at: number; // epoch ms
  readonly outcome: AuditOutcome;
}

/** Écrivain d'audit (journal immuable, append-only). Partagé avec le RBAC (tâche 10). */
export interface AuditLogWriter {
  /**
   * Enregistre une entrée d'audit. L'écriture est faite dans sa PROPRE transaction afin de
   * survivre au rollback de l'opération rejetée (l'audit doit toujours persister).
   */
  record(entry: Omit<AuditLogEntry, 'id'> & { readonly id?: string }): Promise<void>;
}

/** Nom de la table d'audit (cohérent avec `schema.ts` / migration `0001_audit_log`). */
export const AUDIT_LOG_TABLE = 'audit_log';

/** Fabrique d'identifiants (injectable pour des tests déterministes). */
export type IdFactory = () => string;

const SQL_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Écrivain d'audit adossé à `LocalDatabase`. Journal append-only : on n'insère que des entrées,
 * jamais de mise à jour ni de suppression (audit immuable — steering sécurité).
 */
export class SqliteAuditLogWriter implements AuditLogWriter {
  constructor(
    private readonly db: LocalDatabase,
    private readonly idFactory: IdFactory = defaultIdFactory,
  ) {}

  async record(entry: Omit<AuditLogEntry, 'id'> & { readonly id?: string }): Promise<void> {
    const id = entry.id ?? this.idFactory();
    // Transaction dédiée : l'audit persiste même si l'opération métier est annulée.
    await this.db.transaction((tx) => writeAuditEntry(tx, { ...entry, id }));
  }
}

/**
 * Écrit une entrée d'audit dans une transaction donnée (toutes valeurs liées en paramètres).
 * Exposé pour permettre, à terme, d'écrire l'audit dans la même transaction qu'une autre
 * opération si besoin (ex. RBAC), tout en restant 100 % paramétré (Req. 3.7).
 */
export async function writeAuditEntry(tx: Transaction, entry: AuditLogEntry): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${AUDIT_LOG_TABLE} (id, tenant_id, store_id, user_id, fn, at, outcome)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params: [
      entry.id,
      entry.tenantId,
      entry.storeId,
      entry.userId,
      entry.fn,
      entry.at,
      entry.outcome,
    ],
  });
}

// ---------------------------------------------------------------------------------------------
// Couture File_Sync (tâche 6.1) — écriture transactionnelle local-write-first
// ---------------------------------------------------------------------------------------------

/** Types d'entités synchronisables (design.md § File de synchronisation). */
export type SyncEntityKind =
  | 'sale'
  | 'stock_movement'
  | 'supply'
  | 'expense'
  | 'customer'
  | 'credit'
  | 'report';

/** Écriture en attente à enfiler dans la File_Sync, dans la MÊME transaction que l'entité. */
export interface PendingSyncWrite {
  readonly kind: SyncEntityKind;
  readonly localId: string;
  /** Payload JSON sérialisé de l'opération (round-trip — Property 5). */
  readonly payload: string;
  readonly tenantId: string;
  readonly storeId: string;
}

/**
 * Couture d'enfilage File_Sync. Implémentée par la tâche 6.1 (`SyncQueueEntry` + enfilage
 * transactionnel). `save` l'appelle, si fournie, à l'intérieur de sa transaction afin de garantir
 * l'atomicité « opération + entrée File_Sync » (Req. 3.4, Property 2).
 */
export interface SyncEnqueuer {
  enqueue(tx: Transaction, write: PendingSyncWrite): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------------------------

/** Levée lorsqu'une opération cible un tenant_id/store_id étranger au contexte actif (Req. 7.4). */
export class CrossTenantAccessError extends Error {
  constructor(
    readonly context: TenantContext,
    readonly attempted: TenantScoped,
    readonly fn: string,
  ) {
    super(
      "Accès cross-tenant refusé : la donnée n'appartient pas au tenant/magasin actif.",
    );
    this.name = 'CrossTenantAccessError';
  }
}

// ---------------------------------------------------------------------------------------------
// Définition d'un dépôt concret
// ---------------------------------------------------------------------------------------------

/**
 * Décrit comment une entité `T` est mappée sur sa table locale. Fournie par chaque dépôt concret
 * (produits, ventes, clients, ...). La convention impose les colonnes `tenant_id` et `store_id`,
 * indexées sur `(tenant_id, store_id)` (voir `tenantStoreIndexDdl`).
 */
export interface RepositoryDefinition<T extends TenantScoped> {
  /** Nom de la table (identifiant SQL contrôlé par le développeur, validé). */
  readonly tableName: string;
  /** Type de synchronisation associé (pour la couture File_Sync de la tâche 6.1). */
  readonly syncKind?: SyncEntityKind;
  /** Identifiant unique de l'entité (valeur de la colonne `id`). */
  idOf(entity: T): string;
  /**
   * Sérialise l'entité en colonnes -> valeurs liables. DOIT inclure `tenant_id` et `store_id`
   * (égales à `entity.tenantId`/`entity.storeId`) ainsi que `id`.
   */
  toRow(entity: T): Readonly<Record<string, SqlBindValue>>;
  /** Reconstruit l'entité depuis une ligne SQL. */
  fromRow(row: SqlRow): T;
}

/** Options de construction d'un dépôt. */
export interface RepositoryOptions {
  /** Écrivain d'audit (cross-tenant + RBAC). Obligatoire : la garde journalise les rejets. */
  readonly audit: AuditLogWriter;
  /** Couture File_Sync (tâche 6.1). Optionnelle ici ; appelée dans la transaction de `save`. */
  readonly syncEnqueuer?: SyncEnqueuer;
  /** Résolveur de l'utilisateur courant pour les entrées d'audit (défaut : « inconnu »). */
  readonly getCurrentUserId?: () => string;
  /** Horloge injectable (tests déterministes). */
  readonly now?: () => number;
}

/** Utilisateur d'audit par défaut lorsqu'aucune session n'est résolue. */
const UNKNOWN_USER = 'inconnu';

/**
 * Produit le DDL d'index `(tenant_id, store_id)` pour une table d'entité.
 * Convention : toute table d'entité métier est indexée sur `(tenant_id, store_id)` pour des
 * lectures filtrées instantanées et pour appuyer l'isolation (Req. 7.1, design.md § Data Models).
 */
export function tenantStoreIndexDdl(tableName: string, indexName?: string): string {
  assertSqlIdentifier(tableName, 'table');
  const name = indexName ?? `idx_${tableName}_tenant_store`;
  assertSqlIdentifier(name, 'index');
  return `CREATE INDEX IF NOT EXISTS ${name} ON ${tableName} (tenant_id, store_id)`;
}

/** Valide qu'un identifiant SQL (table/colonne/index) est sûr à interpoler dans le texte SQL. */
function assertSqlIdentifier(identifier: string, kind: string): void {
  if (!SQL_IDENTIFIER.test(identifier)) {
    throw new Error(`Identifiant SQL invalide (${kind}) : "${identifier}".`);
  }
}

// ---------------------------------------------------------------------------------------------
// Dépôt générique
// ---------------------------------------------------------------------------------------------

/**
 * Dépôt générique offline-first appliquant l'isolation multi-tenant double niveau.
 *
 * - Lectures (`findAll`, `findById`) : clause SQL paramétrée `WHERE tenant_id = ? AND store_id = ?`
 *   + garde de requête défensive re-vérifiant chaque ligne (exclusion + audit si une ligne
 *   étrangère se présentait — Req. 7.3, Property 17).
 * - Écriture (`save`) : garde préalable rejetant toute entité étrangère (Req. 7.4, Property 18),
 *   puis écriture de l'entité — et, via la couture `SyncEnqueuer`, de son entrée File_Sync — dans
 *   une seule transaction atomique (Req. 3.4).
 */
export class BaseRepository<T extends TenantScoped> implements Repository<T> {
  private readonly audit: AuditLogWriter;
  private readonly syncEnqueuer?: SyncEnqueuer;
  private readonly getCurrentUserId: () => string;
  private readonly now: () => number;

  constructor(
    protected readonly db: LocalDatabase,
    protected readonly definition: RepositoryDefinition<T>,
    options: RepositoryOptions,
  ) {
    assertSqlIdentifier(definition.tableName, 'table');
    this.audit = options.audit;
    this.syncEnqueuer = options.syncEnqueuer;
    this.getCurrentUserId = options.getCurrentUserId ?? (() => UNKNOWN_USER);
    this.now = options.now ?? (() => Date.now());
  }

  async findAll(ctx: TenantContext): Promise<T[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>(this.selectByContextQuery(ctx)),
    );
    return this.guardRows(ctx, rows, `${this.definition.tableName}.findAll`);
  }

  async findById(ctx: TenantContext, id: string): Promise<T | null> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${this.definition.tableName}
              WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [id, ctx.tenantId, ctx.storeId],
      }),
    );
    const guarded = await this.guardRows(ctx, rows, `${this.definition.tableName}.findById`);
    return guarded.length > 0 ? (guarded[0] as T) : null;
  }

  async save(ctx: TenantContext, entity: T): Promise<void> {
    // Garde d'écriture : refus + audit AVANT toute mutation si l'entité est étrangère (Req. 7.4).
    if (entity.tenantId !== ctx.tenantId || entity.storeId !== ctx.storeId) {
      await this.recordCrossTenantAttempt(ctx, `${this.definition.tableName}.save`);
      throw new CrossTenantAccessError(ctx, entity, `${this.definition.tableName}.save`);
    }

    const row = this.definition.toRow(entity);
    this.assertRowMatchesContext(ctx, row);

    await this.db.transaction(async (tx) => {
      await this.insertOrReplace(tx, row);
      // Couture File_Sync (tâche 6.1) : enfilage dans la MÊME transaction (atomicité, Property 2).
      if (this.syncEnqueuer && this.definition.syncKind) {
        await this.syncEnqueuer.enqueue(tx, {
          kind: this.definition.syncKind,
          localId: this.definition.idOf(entity),
          payload: JSON.stringify(this.definition.toRow(entity)),
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
        });
      }
    });
  }

  /** Requête de lecture filtrée par le double contexte (valeurs liées en paramètres). */
  private selectByContextQuery(ctx: TenantContext): ParameterizedQuery {
    return {
      sql: `SELECT * FROM ${this.definition.tableName}
            WHERE tenant_id = ? AND store_id = ?`,
      params: [ctx.tenantId, ctx.storeId],
    };
  }

  /**
   * Garde de requête défensive : ne conserve que les lignes appartenant au contexte actif ; toute
   * ligne étrangère (cas théorique impossible vu la clause WHERE) est exclue ET journalisée comme
   * tentative d'accès cross-tenant (Req. 7.3, 7.4, Property 17/18).
   */
  private async guardRows(ctx: TenantContext, rows: SqlRow[], fn: string): Promise<T[]> {
    const result: T[] = [];
    for (const row of rows) {
      if (row['tenant_id'] !== ctx.tenantId || row['store_id'] !== ctx.storeId) {
        await this.recordCrossTenantAttempt(ctx, fn);
        continue;
      }
      result.push(this.definition.fromRow(row));
    }
    return result;
  }

  /** Construit et exécute un INSERT OR REPLACE paramétré depuis la ligne sérialisée. */
  private async insertOrReplace(tx: Transaction, row: Readonly<Record<string, SqlBindValue>>): Promise<void> {
    const columns = Object.keys(row);
    for (const column of columns) {
      assertSqlIdentifier(column, 'column');
    }
    const placeholders = columns.map(() => '?').join(', ');
    const params = columns.map((column) => row[column] as SqlBindValue);
    await tx.run({
      sql: `INSERT OR REPLACE INTO ${this.definition.tableName} (${columns.join(', ')})
            VALUES (${placeholders})`,
      params,
    });
  }

  /** Vérifie que la ligne sérialisée porte bien le tenant_id/store_id du contexte (cohérence). */
  private assertRowMatchesContext(ctx: TenantContext, row: Readonly<Record<string, SqlBindValue>>): void {
    if (row['tenant_id'] !== ctx.tenantId || row['store_id'] !== ctx.storeId) {
      throw new Error(
        "Incohérence de mapping : toRow() doit produire tenant_id/store_id égaux au contexte actif.",
      );
    }
  }

  /** Journalise une tentative d'accès cross-tenant (entrée d'audit dédiée et immuable). */
  private async recordCrossTenantAttempt(ctx: TenantContext, fn: string): Promise<void> {
    await this.audit.record({
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      userId: this.getCurrentUserId(),
      fn,
      at: this.now(),
      outcome: 'cross_tenant_attempt',
    });
  }
}
