// Moteur de base locale de PRODUCTION : Expo_SQLite + SQLCipher + Drizzle.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
// Requirements: 3.1 (persistance intégrale, survit au redémarrage app/appareil, sans limite),
//               3.2 (chiffrement au repos via SQLCipher), 3.7 (requêtes paramétrées).
//
// ⚠️ CONTRAINTE NATIVE SQLCipher
//   `expo-sqlite` n'embarque pas SQLCipher dans le runtime Expo Go / managé standard. Le
//   chiffrement (PRAGMA key) nécessite un **build natif personnalisé** : Expo Dev Client ou
//   EAS Build avec SQLCipher activé (voir `app.json` plugin `expo-sqlite`
//   `{ "useSQLCipher": true }` et la doc Expo). Ce moteur n'est donc PAS exécutable dans
//   l'environnement Jest/Node ; les tests de la couche `data` utilisent `InMemoryLocalDatabase`.
//
// Drizzle : exposé via le getter `drizzle` pour les requêtes typées paramétrées des repositories
//   (tâches 5.x). L'API transactionnelle cross-moteur (`Transaction`) reste, elle, fondée sur des
//   primitives explicitement paramétrées (Req. 3.7).

import * as SQLite from 'expo-sqlite';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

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

/** Nom de fichier par défaut de la base locale chiffrée. */
const DEFAULT_DATABASE_NAME = 'opaysbiz.db';

function toBindParams(query: ParameterizedQuery): SQLite.SQLiteBindValue[] {
  return [...(query.params ?? [])] as SQLite.SQLiteBindValue[];
}

/** Transaction adossée à une `SQLiteDatabase` Expo. Toutes les méthodes sont paramétrées. */
class ExpoSqliteTransaction implements Transaction {
  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async run(query: ParameterizedQuery): Promise<SqlRunResult> {
    const result = await this.db.runAsync(query.sql, toBindParams(query));
    return { rowsAffected: result.changes, lastInsertRowId: result.lastInsertRowId };
  }

  async all<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow[]> {
    return this.db.getAllAsync<TRow>(query.sql, toBindParams(query));
  }

  async get<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow | null> {
    return this.db.getFirstAsync<TRow>(query.sql, toBindParams(query));
  }
}

/**
 * Implémentation production de `LocalDatabase` sur Expo_SQLite + SQLCipher + Drizzle.
 */
export class ExpoSqliteLocalDatabase implements LocalDatabase {
  private db: SQLite.SQLiteDatabase | null = null;
  private drizzleDb: ExpoSQLiteDatabase<typeof schema> | null = null;

  constructor(private readonly databaseName: string = DEFAULT_DATABASE_NAME) {}

  async open(encryptionKey: string): Promise<void> {
    assertValidEncryptionKey(encryptionKey);
    if (this.db) {
      return; // déjà ouverte (idempotent)
    }

    const db = await SQLite.openDatabaseAsync(this.databaseName);

    // Active SQLCipher : la clé brute (256 bits) est fournie en hexadécimal via PRAGMA key.
    // `encryptionKey` a été validé comme 64 hex stricts → aucune injection possible dans ce PRAGMA
    // (les PRAGMA SQLite n'acceptent pas de liaison de paramètres). C'est l'unique exception
    // documentée à la règle « SQL paramétré » et elle ne concerne pas une valeur de données.
    await db.execAsync(`PRAGMA key = "x'${encryptionKey}'"`);
    // Vérifie que la base est lisible avec la clé (échoue si clé incorrecte / base corrompue).
    await db.execAsync('PRAGMA cipher_integrity_check; PRAGMA foreign_keys = ON;');

    this.db = db;
    this.drizzleDb = drizzle(db, { schema });

    // Applique les migrations en attente de façon atomique.
    await this.transaction((tx) => runMigrations(tx));
  }

  async transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const db = this.requireDb();
    let result: T;
    // `withTransactionAsync` valide (COMMIT) si la tâche réussit, et annule (ROLLBACK) si elle
    // lève — garantissant l'atomicité (Req. 3.4/3.5 : aucune donnée partielle).
    await db.withTransactionAsync(async () => {
      result = await work(new ExpoSqliteTransaction(db));
    });
    // `result` est forcément assigné si `withTransactionAsync` n'a pas levé.
    return result!;
  }

  async close(): Promise<void> {
    if (this.db) {
      await this.db.closeAsync();
      this.db = null;
      this.drizzleDb = null;
    }
  }

  /** Poignée Drizzle typée pour les requêtes paramétrées des repositories (tâches 5.x). */
  get drizzle(): ExpoSQLiteDatabase<typeof schema> {
    if (!this.drizzleDb) {
      throw new Error('Base locale non ouverte : appelez open() avant drizzle.');
    }
    return this.drizzleDb;
  }

  private requireDb(): SQLite.SQLiteDatabase {
    if (!this.db) {
      throw new Error('Base locale non ouverte : appelez open() avant toute transaction.');
    }
    return this.db;
  }
}
