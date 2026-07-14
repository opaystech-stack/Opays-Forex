// Moteur de base locale EN MÉMOIRE pour les TESTS : SQLite (sql.js / WASM) + Drizzle.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
//
// Pourquoi ?
//   Le moteur de production (`ExpoSqliteLocalDatabase`) repose sur SQLCipher, qui exige un
//   binding natif (Expo Dev Client / EAS Build) et n'est donc pas exécutable dans Jest/Node.
//   La conception (design.md § Testing Strategy) prévoit de tester la couche `data` avec un
//   `LocalDatabase` EN MÉMOIRE. Ce moteur est un vrai moteur SQLite (sql.js, compilé en
//   WebAssembly, 100 % JavaScript, sans binding natif) : il exécute donc de vraies requêtes
//   paramétrées et de vraies transactions, sans simulacre ni données factices.
//
//   Il implémente EXACTEMENT la même interface `LocalDatabase` que le moteur de production, ce
//   qui permet aux tests des repositories / File_Sync (tâches 5.x, 6.x) de s'exécuter sans I/O
//   native. Le chiffrement n'a pas de sens en mémoire : la clé est validée (pour respecter le
//   contrat) mais aucun chiffrement réel n'est appliqué.
//
//   Note d'exécution : sql.js charge un binaire `.wasm`. Le constructeur accepte une fabrique
//   `initSqlJs` et une `config` injectables, afin que les tâches de test ultérieures puissent
//   localiser le `.wasm` (option `locateFile`) selon l'environnement Jest.

import { drizzle as drizzleSqlJs, type SQLJsDatabase } from 'drizzle-orm/sql-js';
import type { Database, SqlJsStatic, SqlValue } from 'sql.js';

import {
  assertValidEncryptionKey,
  type LocalDatabase,
  type ParameterizedQuery,
  type SqlRow,
  type SqlRunResult,
  type Transaction,
} from './local-database';
import { runMigrations } from './migrations';
import * as schema from './schema';

/** Fabrique d'initialisation de sql.js (injectable pour configurer le chargement du `.wasm`). */
export type SqlJsInitFn = (config?: unknown) => Promise<SqlJsStatic>;

const defaultInit: SqlJsInitFn = async (config) => {
  const mod = await import('sql.js');
  const init = mod.default as unknown as SqlJsInitFn;
  return init(config);
};

/** Convertit les valeurs liées vers le domaine accepté par sql.js (booléen → 0/1). */
function toSqlJsParams(query: ParameterizedQuery): SqlValue[] {
  return (query.params ?? []).map((value) =>
    typeof value === 'boolean' ? (value ? 1 : 0) : value,
  );
}

/** Transaction adossée à une base sql.js en mémoire. Toutes les méthodes sont paramétrées. */
class SqlJsTransaction implements Transaction {
  constructor(private readonly db: Database) {}

  async run(query: ParameterizedQuery): Promise<SqlRunResult> {
    this.db.run(query.sql, toSqlJsParams(query));
    return {
      rowsAffected: this.db.getRowsModified(),
      lastInsertRowId: this.lastInsertRowId(),
    };
  }

  async all<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow[]> {
    const stmt = this.db.prepare(query.sql);
    try {
      stmt.bind(toSqlJsParams(query));
      const rows: TRow[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as unknown as TRow);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async get<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow | null> {
    const rows = await this.all<TRow>(query);
    return rows.length > 0 ? (rows[0] as TRow) : null;
  }

  private lastInsertRowId(): number {
    const result = this.db.exec('SELECT last_insert_rowid() AS id');
    const value = result[0]?.values?.[0]?.[0];
    return typeof value === 'number' ? value : 0;
  }
}

/**
 * Implémentation EN MÉMOIRE de `LocalDatabase` (tests) sur sql.js + Drizzle.
 */
export class InMemoryLocalDatabase implements LocalDatabase {
  private db: Database | null = null;
  private drizzleDb: SQLJsDatabase<typeof schema> | null = null;

  constructor(
    private readonly init: SqlJsInitFn = defaultInit,
    private readonly config?: unknown,
    /**
     * Image binaire SQLite optionnelle à restaurer à l'ouverture. Permet de simuler un
     * REDÉMARRAGE de l'application/appareil dans les tests : on exporte l'image d'une base
     * (`exportSnapshot()`), puis on rouvre une nouvelle instance à partir de ces octets — la
     * persistance locale (Req. 3.1) est ainsi vérifiable de bout en bout, sans I/O native.
     */
    private readonly initialSnapshot?: Uint8Array,
  ) {}

  async open(encryptionKey: string): Promise<void> {
    // Respecte le contrat (clé 256 bits hex) bien que le chiffrement n'ait pas de sens en mémoire.
    assertValidEncryptionKey(encryptionKey);
    if (this.db) {
      return; // déjà ouverte (idempotent)
    }

    const SQL = await this.init(this.config);
    // Restaure l'image fournie (redémarrage simulé) ou crée une base vierge.
    const db = this.initialSnapshot
      ? new SQL.Database(this.initialSnapshot)
      : new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');

    this.db = db;
    this.drizzleDb = drizzleSqlJs(db, { schema });

    await this.transaction((tx) => runMigrations(tx));
  }

  async transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const db = this.requireDb();
    db.run('BEGIN');
    try {
      const result = await work(new SqlJsTransaction(db));
      db.run('COMMIT');
      return result;
    } catch (error) {
      // ROLLBACK complet : aucune donnée partielle (atomicité — Req. 3.4/3.5).
      db.run('ROLLBACK');
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.drizzleDb = null;
    }
  }

  /**
   * Exporte l'image binaire complète de la base SQLite en mémoire (format fichier `.sqlite`).
   * Sert à simuler un redémarrage : `new InMemoryLocalDatabase(init, config, snapshot)` rouvre
   * une base identique à partir de ces octets (persistance locale — Req. 3.1).
   */
  exportSnapshot(): Uint8Array {
    return this.requireDb().export();
  }

  /** Poignée Drizzle typée pour les requêtes paramétrées (parité avec le moteur de production). */
  get drizzle(): SQLJsDatabase<typeof schema> {
    if (!this.drizzleDb) {
      throw new Error('Base locale non ouverte : appelez open() avant drizzle.');
    }
    return this.drizzleDb;
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new Error('Base locale non ouverte : appelez open() avant toute transaction.');
    }
    return this.db;
  }
}
