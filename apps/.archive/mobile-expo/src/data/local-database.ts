// Abstraction `LocalDatabase` — moteur de base locale chiffrée, interchangeable.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
// Requirements: 3.1 (persistance intégrale, survit au redémarrage), 3.2 (chiffrement au repos),
//               3.7 (requêtes paramétrées, aucune concaténation de valeurs dans le SQL).
//
// Pourquoi une abstraction ?
//   La conception impose que le moteur SQLite reste interchangeable sans toucher au métier
//   (design.md § Décisions de conception). On définit donc une interface minimale `LocalDatabase`
//   que deux moteurs implémentent :
//     - `ExpoSqliteLocalDatabase` (production) : Expo_SQLite + SQLCipher (clé `PRAGMA key`) + Drizzle.
//     - `InMemoryLocalDatabase` (tests)       : SQLite en mémoire (sql.js) + Drizzle, sans I/O réelle.
//   Les deux exposent EXACTEMENT la même interface, ce qui permet de tester la couche `data`
//   avec un `LocalDatabase` en mémoire (design.md § Testing Strategy).
//
// Sécurité SQL (Req. 3.7) : le seul point d'exécution SQL exposé par cette abstraction est
//   `Transaction`, dont toutes les méthodes séparent le **texte SQL** (placeholders `?`) des
//   **valeurs** (liées séparément). Il est ainsi structurellement impossible de concaténer une
//   valeur dans le texte SQL via cette API.

/** Valeur liable à un placeholder SQL `?`. Jamais concaténée dans le texte SQL. */
export type SqlBindValue = string | number | boolean | Uint8Array | null;

/**
 * Requête paramétrée : le texte SQL ne contient que des placeholders `?` ; les valeurs sont
 * fournies séparément dans `params` et liées par le moteur (anti-injection, Req. 3.7).
 */
export interface ParameterizedQuery {
  /** Texte SQL avec placeholders `?` uniquement (aucune valeur interpolée). */
  readonly sql: string;
  /** Valeurs liées aux placeholders, dans l'ordre. */
  readonly params?: readonly SqlBindValue[];
}

/** Résultat d'une écriture (INSERT/UPDATE/DELETE/DDL). */
export interface SqlRunResult {
  readonly rowsAffected: number;
  readonly lastInsertRowId: number;
}

/** Ligne générique retournée par une lecture. */
export type SqlRow = Record<string, SqlBindValue>;

/**
 * Poignée de transaction atomique. Toutes les opérations exécutées via une même `Transaction`
 * sont validées (COMMIT) ou annulées (ROLLBACK) ensemble (atomicité — Req. 3.4/3.5).
 * Toutes les méthodes sont paramétrées (Req. 3.7).
 */
export interface Transaction {
  /** Exécute une écriture paramétrée. */
  run(query: ParameterizedQuery): Promise<SqlRunResult>;
  /** Exécute une lecture paramétrée et renvoie toutes les lignes. */
  all<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow[]>;
  /** Exécute une lecture paramétrée et renvoie la première ligne (ou null). */
  get<TRow extends SqlRow = SqlRow>(query: ParameterizedQuery): Promise<TRow | null>;
}

/**
 * Abstraction du moteur de base locale chiffrée (interchangeable).
 *
 * Contrat :
 *  - `open(encryptionKey)` ouvre la base, applique la clé de chiffrement (256 bits) et exécute
 *    les migrations en attente. Idempotent : un second `open` ne ré-applique pas les migrations.
 *  - `transaction(work)` exécute `work` dans une transaction atomique ; toute exception déclenche
 *    un ROLLBACK complet (aucune donnée partielle — Req. 3.5) et est propagée.
 *  - `close()` libère les ressources du moteur.
 */
export interface LocalDatabase {
  /**
   * Ouvre la base avec la clé de chiffrement (256 bits, 64 caractères hexadécimaux) et applique
   * les migrations en attente.
   * @throws si la clé est invalide ou si l'ouverture échoue.
   */
  open(encryptionKey: string): Promise<void>;

  /**
   * Exécute un travail dans une transaction atomique et renvoie son résultat.
   * En cas d'échec, la transaction est intégralement annulée (ROLLBACK).
   */
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;

  /** Ferme la base et libère les ressources. */
  close(): Promise<void>;
}

/** Longueur attendue de la clé de chiffrement en caractères hexadécimaux (256 bits = 64 hex). */
export const ENCRYPTION_KEY_HEX_LENGTH = 64;

const HEX_256_BIT = /^[0-9a-fA-F]{64}$/;

/**
 * Valide que la clé de chiffrement est une chaîne hexadécimale de 256 bits (64 hex).
 *
 * La clé provient de `SecureTokenStore.getOrCreateDbKey()` (tâche 4.2). On exige un format
 * hexadécimal strict car SQLCipher reçoit la clé brute via `PRAGMA key = "x'<hex>'"` : la
 * validation stricte garantit qu'aucun caractère arbitraire ne peut être injecté dans ce PRAGMA.
 *
 * @throws {Error} si la clé n'est pas exactement 64 caractères hexadécimaux.
 */
export function assertValidEncryptionKey(encryptionKey: string): void {
  if (!HEX_256_BIT.test(encryptionKey)) {
    throw new Error(
      `Clé de chiffrement invalide : 256 bits hexadécimaux attendus (${ENCRYPTION_KEY_HEX_LENGTH} caractères hex).`,
    );
  }
}
