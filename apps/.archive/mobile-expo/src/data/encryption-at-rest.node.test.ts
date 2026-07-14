/**
 * @jest-environment node
 *
 * Tests smoke — Chiffrement au repos + SQL paramétré de la couche Data (tâche 4.3).
 *
 * Requirements:
 *   - 3.2 : « THE App_Mobile SHALL chiffrer la base locale Expo_SQLite au repos de sorte que
 *           son contenu ne soit pas lisible en clair sans la clé de chiffrement. »
 *   - 3.7 : « THE App_Mobile SHALL exécuter toute requête sur Expo_SQLite via des requêtes
 *           paramétrées, sans concaténation de valeurs dans le texte SQL. »
 *
 * ─── Environnement « node » (et NON jest-expo) ─────────────────────────────────────────────
 *   Les tests de la couche Data SQLite tournent dans le projet Jest « node »
 *   (convention de nommage `*.node.test.ts`). L'environnement navigateur-like de `jest-expo`
 *   casse le chargement du WASM de sql.js et n'est pas adapté à la couche données ; on force
 *   donc l'environnement Node (`@jest-environment node` + `testMatch` du projet « node »).
 *
 * ─── Pourquoi des tests « smoke » et non une vérification complète du chiffrement au repos ──
 *   Le chiffrement réel repose sur **SQLCipher**, activé via un binding **natif** (Expo Dev
 *   Client / EAS Build, plugin expo-sqlite `useSQLCipher`). Ce binding natif n'existe pas dans
 *   l'environnement Jest/Node : il est donc **impossible** d'écrire ici un test qui ouvre un
 *   fichier `.db` chiffré et démontre, octet par octet, que le contenu est illisible sans la clé.
 *   Cette vérification « ciphertext-at-rest » complète relève d'un **build natif** et fait l'objet
 *   d'une **vérification manuelle / EAS** (cf. caveat documenté dans `expo-sqlite-database.ts`).
 *
 *   À la place, on valide de façon runnable et déterministe le *principe* qui garantit le
 *   chiffrement au repos :
 *     1. La base ne peut pas être ouverte sans une clé de 256 bits valide
 *        (`assertValidEncryptionKey` + `open()` du moteur de production rejettent toute clé
 *         vide / mal formée AVANT toute opération native — donc aucun accès en clair).
 *     2. Le moteur de production applique la clé (`PRAGMA key`) **avant** toute lecture/écriture
 *        de données : aucune donnée n'est jamais touchée en clair avant l'activation de la clé.
 *
 *   Pour le SQL paramétré (Req. 3.7), on ajoute un **contrôle statique** de l'implémentation
 *   `LocalDatabase` (tâche 4.1) et de ses dépendances : aucune valeur n'est concaténée /
 *   interpolée dans le texte SQL (les valeurs passent par des placeholders `?` + `params`).
 *
 * Ce fichier n'implémente AUCUNE propriété de conception numérotée (Property 1..59) : ce sont
 * des tests smoke/intégration de la couche Data.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// On isole le test sur l'ordonnancement des appels SQLite natifs : Drizzle n'est pas sous test
// ici (il sert aux requêtes typées des repositories, tâches 5.x). On le remplace par un stub
// inerte afin que `open()` n'exerce que les primitives expo-sqlite que nous instrumentons.
jest.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: () => ({}),
}));

// Fausse base expo-sqlite qui ENREGISTRE l'ordre des appels natifs (sans aucune I/O réelle).
// Elle n'altère pas le comportement : elle se contente de journaliser pour vérifier que la clé
// (`PRAGMA key`) est posée avant toute lecture/écriture de données.
type CallOp = 'exec' | 'run' | 'all' | 'get' | 'tx' | 'close';
interface RecordedCall {
  readonly op: CallOp;
  readonly sql?: string;
}

// Préfixe `mock*` : autorisé par babel-plugin-jest-hoist à être référencé dans la fabrique
// hoistée de `jest.mock` ci-dessous (les variables hors-portée sans ce préfixe sont interdites).
const mockState: { calls: RecordedCall[] } = { calls: [] };

// Idem : fabrique préfixée `mock*` pour être référencée légalement dans le factory hoisté.
function mockMakeFakeDb() {
  return {
    execAsync: async (sql: string) => {
      mockState.calls.push({ op: 'exec', sql });
    },
    runAsync: async (sql: string) => {
      mockState.calls.push({ op: 'run', sql });
      return { changes: 0, lastInsertRowId: 0 };
    },
    getAllAsync: async (sql: string) => {
      mockState.calls.push({ op: 'all', sql });
      return [] as unknown[];
    },
    getFirstAsync: async (sql: string) => {
      mockState.calls.push({ op: 'get', sql });
      return null;
    },
    withTransactionAsync: async (work: () => Promise<void>) => {
      mockState.calls.push({ op: 'tx' });
      await work();
    },
    closeAsync: async () => {
      mockState.calls.push({ op: 'close' });
    },
  };
}

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => mockMakeFakeDb()),
}));

// Importés APRÈS les `jest.mock` (hoistés) afin de charger les modules instrumentés.
import { assertValidEncryptionKey, ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { ExpoSqliteLocalDatabase } from './expo-sqlite-database';

/** Clé valide : 256 bits = 64 caractères hexadécimaux. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const DATA_OPS: readonly CallOp[] = ['run', 'all', 'get'];

describe('Chiffrement au repos (smoke) — Req. 3.2', () => {
  beforeEach(() => {
    mockState.calls = [];
  });

  describe('La base exige une clé de 256 bits valide (sinon : pas d’ouverture)', () => {
    it('accepte une clé hexadécimale de 256 bits', () => {
      expect(() => assertValidEncryptionKey(VALID_KEY)).not.toThrow();
    });

    it.each([
      ['chaîne vide', ''],
      ['trop courte (63 hex)', 'a'.repeat(63)],
      ['trop longue (65 hex)', 'a'.repeat(65)],
      ['caractères non hexadécimaux', `${'z'.repeat(64)}`],
      ['hex avec espace', `${'a'.repeat(63)} `],
    ])('rejette une clé invalide : %s', (_label, badKey) => {
      expect(() => assertValidEncryptionKey(badKey)).toThrow();
    });

    it('le moteur de production refuse d’ouvrir la base sans clé valide (clé vide)', async () => {
      const db = new ExpoSqliteLocalDatabase();
      await expect(db.open('')).rejects.toThrow();
      // Aucune ouverture native, donc aucun accès en clair n’a pu avoir lieu.
      expect(mockState.calls).toEqual([]);
    });

    it('le moteur de production refuse d’ouvrir la base avec une clé mal formée', async () => {
      const db = new ExpoSqliteLocalDatabase();
      await expect(db.open('not-a-valid-key')).rejects.toThrow();
      expect(mockState.calls).toEqual([]);
    });
  });

  describe('La clé de chiffrement (PRAGMA key) est posée avant tout accès aux données', () => {
    it('exécute `PRAGMA key` comme tout premier ordre, avant toute lecture/écriture', async () => {
      const db = new ExpoSqliteLocalDatabase();
      await db.open(VALID_KEY);

      // Le tout premier appel natif doit être l’activation de la clé SQLCipher.
      expect(mockState.calls.length).toBeGreaterThan(0);
      const first = mockState.calls[0];
      expect(first?.op).toBe('exec');
      expect(first?.sql).toMatch(/^PRAGMA key\s*=/i);
    });

    it('inclut la clé fournie dans le PRAGMA key (et rien d’autre que des PRAGMA avant)', async () => {
      const db = new ExpoSqliteLocalDatabase();
      await db.open(VALID_KEY);

      const pragmaKeyIndex = mockState.calls.findIndex(
        (c) => c.op === 'exec' && /^PRAGMA key\s*=/i.test(c.sql ?? ''),
      );
      expect(pragmaKeyIndex).toBe(0);
      expect(mockState.calls[pragmaKeyIndex]?.sql).toContain(VALID_KEY);
    });

    it('n’effectue aucune lecture/écriture de données avant le PRAGMA key', async () => {
      const db = new ExpoSqliteLocalDatabase();
      await db.open(VALID_KEY);

      const pragmaKeyIndex = mockState.calls.findIndex(
        (c) => c.op === 'exec' && /^PRAGMA key\s*=/i.test(c.sql ?? ''),
      );
      const firstDataIndex = mockState.calls.findIndex((c) => DATA_OPS.includes(c.op));

      // Les migrations ont bien tourné (donc des accès données ont eu lieu)…
      expect(firstDataIndex).toBeGreaterThan(-1);
      // …mais TOUS strictement après l’activation de la clé.
      expect(firstDataIndex).toBeGreaterThan(pragmaKeyIndex);
      const dataBeforeKey = mockState.calls
        .slice(0, pragmaKeyIndex)
        .filter((c) => DATA_OPS.includes(c.op));
      expect(dataBeforeKey).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Contrôle statique du SQL paramétré (Req. 3.7) — tâche 4.1 (LocalDatabase) et dépendances
// ---------------------------------------------------------------------------------------------
//
// Objectif : prouver, par analyse du SOURCE de la couche Data, qu'aucune VALEUR n'est concaténée
// ni interpolée dans le texte SQL. Les valeurs doivent toujours passer par des placeholders `?`
// liés via `params`. Seules sont tolérées dans le texte SQL :
//   - des interpolations d'IDENTIFIANTS contrôlés par le développeur (nom de table/index/colonnes),
//     validés par `assertSqlIdentifier` côté implémentation ;
//   - la chaîne de placeholders (`?, ?, ...`) elle-même ;
//   - l'unique exception NATIVE documentée : `PRAGMA key = "x'<hex>'"` (SQLCipher n'accepte pas
//     de liaison de paramètres dans un PRAGMA ; la clé est validée comme 64 hex stricts).

/** Fichiers source de la couche Data soumis au contrôle statique. */
const DATA_LAYER_SOURCES = [
  'local-database.ts',
  'expo-sqlite-database.ts',
  'in-memory-database.ts',
  'migrations.ts',
  'repository.ts',
  'sync-queue.ts',
] as const;

/**
 * Interpolations STRUCTURELLES autorisées dans le texte SQL (identifiants contrôlés / placeholders).
 * Ce ne sont JAMAIS des valeurs de données : noms de table/index validés (`assertSqlIdentifier`),
 * liste de colonnes, et la chaîne de placeholders. Toute autre interpolation fait échouer le test.
 */
const ALLOWED_SQL_INTERPOLATIONS = new Set<string>([
  'MIGRATIONS_TABLE',
  'AUDIT_LOG_TABLE',
  'SYNC_QUEUE_TABLE',
  'this.definition.tableName',
  'tableName',
  'name',
  "columns.join(', ')",
  'placeholders',
]);

/** Mots-clés signalant qu'une chaîne contient du SQL exécutable. */
const SQL_KEYWORD = /\b(SELECT|INSERT|UPDATE|DELETE|CREATE|PRAGMA|VALUES|WHERE|FROM|INTO|REPLACE)\b/i;

/** Retire les commentaires de ligne et de bloc afin de n'analyser que le code exécutable. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** Extrait le contenu de tous les littéraux gabarits (template strings) du source. */
function extractTemplateLiterals(code: string): string[] {
  const literals: string[] = [];
  const re = /`([^`]*)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code)) !== null) {
    literals.push(match[1] ?? '');
  }
  return literals;
}

/** Extrait les expressions interpolées `${...}` d'un littéral gabarit. */
function extractInterpolations(literal: string): string[] {
  const interps: string[] = [];
  const re = /\$\{([^}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(literal)) !== null) {
    interps.push((match[1] ?? '').trim());
  }
  return interps;
}

function readSource(file: string): string {
  return readFileSync(join(__dirname, file), 'utf8');
}

describe('SQL paramétré — contrôle statique de la couche Data (Req. 3.7)', () => {
  it('aucune valeur n’est concaténée dans le texte SQL (opérateur `+` interdit autour de SQL)', () => {
    // Une concaténation interdite ressemblerait à : "SELECT ... WHERE x = " + value
    const concatBeforePlus =
      /(['"`])[^'"`]*\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|VALUES|INTO|SET)\b[^'"`]*\1\s*\+/i;
    const concatAfterPlus =
      /\+\s*(['"`])[^'"`]*\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|VALUES|INTO|SET)\b/i;

    for (const file of DATA_LAYER_SOURCES) {
      const code = stripComments(readSource(file));
      expect({ file, hit: concatBeforePlus.test(code) }).toEqual({ file, hit: false });
      expect({ file, hit: concatAfterPlus.test(code) }).toEqual({ file, hit: false });
    }
  });

  it('toute interpolation dans un littéral SQL est un identifiant structurel autorisé (jamais une valeur)', () => {
    for (const file of DATA_LAYER_SOURCES) {
      const code = stripComments(readSource(file));
      const sqlLiterals = extractTemplateLiterals(code).filter((lit) => SQL_KEYWORD.test(lit));

      for (const literal of sqlLiterals) {
        const isPragma = /\bPRAGMA\b/i.test(literal);
        for (const interp of extractInterpolations(literal)) {
          if (isPragma) {
            // Exception NATIVE documentée : la clé SQLCipher (validée 64 hex) dans un PRAGMA.
            expect({ file, interp }).toEqual({ file, interp: 'encryptionKey' });
          } else {
            expect({ file, interp, allowed: ALLOWED_SQL_INTERPOLATIONS.has(interp) }).toEqual({
              file,
              interp,
              allowed: true,
            });
          }
        }
      }
    }
  });

  it('les écritures de données utilisent des placeholders `?` (et non des valeurs littérales)', () => {
    // Garde-fou ciblé : les INSERT des modules d'écriture lient leurs valeurs par `?`.
    for (const file of ['migrations.ts', 'repository.ts', 'sync-queue.ts'] as const) {
      const code = stripComments(readSource(file));
      const inserts = extractTemplateLiterals(code).filter((lit) => /\bINSERT\b/i.test(lit));
      expect(inserts.length).toBeGreaterThan(0);
      for (const insert of inserts) {
        if (/\bVALUES\b/i.test(insert)) {
          // La clause VALUES (...) ne contient que des placeholders `?` (éventuellement via
          // `${placeholders}`), jamais une valeur littérale interpolée.
          const valuesClause = insert.slice(insert.search(/\bVALUES\b/i));
          const hasPlaceholder = /\?|\$\{placeholders\}/.test(valuesClause);
          expect({ insert, hasPlaceholder }).toEqual({ insert, hasPlaceholder: true });
        }
      }
    }
  });
});
