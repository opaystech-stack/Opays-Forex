/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 6.3.
 *
 * Feature: mobile-expo-rewrite, Property 3: Aucune dépendance réseau bloquante hors ligne — Pour
 * toute opération métier exécutée avec le réseau désactivé, l'opération aboutit à une écriture
 * locale sans qu'aucun message « connexion requise » ni écran de chargement réseau bloquant ne
 * soit émis.
 *
 * **Validates: Requirements 3.6, 10.7, 12.1, 13.5, 17.5, 20.3**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, aucun simulacre de données. Le réseau est
 * RENDU INDISPONIBLE de façon agressive : `global.fetch` est remplacé par une fonction qui lève
 * une erreur dès qu'elle est appelée (et toute sortie console est capturée). On vérifie ensuite
 * que, pour toute opération métier (vente, mouvement de stock, approvisionnement, dépense, client,
 * crédit), `BaseRepository.save` :
 *   1. aboutit à une écriture locale persistée (entité + entrée File_Sync), donc ne dépend
 *      d'aucun appel réseau pour réussir (Req. 3.6) ;
 *   2. n'a déclenché AUCUN appel réseau (`fetch` jamais invoqué) — preuve de l'absence de
 *      dépendance réseau bloquante (offline-first strict) ;
 *   3. n'a émis AUCUN message « connexion requise » ni écran de chargement réseau (aucune sortie
 *      console contenant ces marqueurs).
 */
import { describe, it, beforeAll, afterAll, expect } from '@jest/globals';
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
  type SyncEntityKind,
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

/**
 * Types d'opérations métier réellement écrites en local (on exclut `report`, qui n'est pas une
 * opération métier saisie par l'utilisateur). Toutes doivent fonctionner hors réseau.
 */
const BUSINESS_KINDS: readonly SyncEntityKind[] = [
  'sale',
  'stock_movement',
  'supply',
  'expense',
  'customer',
  'credit',
];

/** Marqueurs interdits dans toute sortie : message « connexion requise » / chargement réseau. */
const FORBIDDEN_MARKERS = [/connexion requise/i, /connexion internet/i, /réseau requis/i];

/** Opération métier minimale et représentative (montant entier en unités mineures — OHADA). */
interface BusinessOperation extends TenantScoped {
  readonly id: string;
  readonly kind: SyncEntityKind;
  readonly label: string;
  readonly amountMinor: number;
}

/** Définition de dépôt par type de synchronisation (table partagée, `syncKind` variable). */
function operationDef(kind: SyncEntityKind): RepositoryDefinition<BusinessOperation> {
  return {
    tableName: 'business_operation',
    syncKind: kind,
    idOf: (o) => o.id,
    toRow: (o) => ({
      id: o.id,
      kind: o.kind,
      label: o.label,
      amount_minor: o.amountMinor,
      tenant_id: o.tenantId,
      store_id: o.storeId,
    }),
    fromRow: (row) => ({
      id: String(row['id']),
      kind: String(row['kind']) as SyncEntityKind,
      label: String(row['label']),
      amountMinor: Number(row['amount_minor']),
      tenantId: String(row['tenant_id']),
      storeId: String(row['store_id']),
    }),
  };
}

describe('Property 3 — Aucune dépendance réseau bloquante hors ligne (tâche 6.3)', () => {
  let db: InMemoryLocalDatabase;

  // Sauvegarde des globals/console pour restauration après la suite.
  const originalFetch = (globalThis as { fetch?: unknown }).fetch;
  const originalConsole = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
  };

  /** Compteur d'appels réseau : toute invocation de `fetch` est une violation offline-first. */
  let fetchCalls = 0;
  /** Sorties console capturées (pour détecter un message « connexion requise »). */
  let consoleOutput: string[] = [];

  beforeAll(async () => {
    // Réseau RENDU INDISPONIBLE : tout appel à fetch lève immédiatement (et est compté).
    (globalThis as { fetch: unknown }).fetch = (...args: unknown[]) => {
      fetchCalls += 1;
      void args;
      throw new Error('Réseau désactivé (offline) : aucun appel réseau ne doit avoir lieu.');
    };

    // Capture de toute sortie console afin de vérifier l'absence de message bloquant.
    const capture =
      (level: string) =>
      (...args: unknown[]): void => {
        consoleOutput.push(`${level}: ${args.map((a) => String(a)).join(' ')}`);
      };
    console.log = capture('log');
    console.info = capture('info');
    console.warn = capture('warn');
    console.error = capture('error');
    console.debug = capture('debug');

    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE TABLE IF NOT EXISTS business_operation (
                id TEXT PRIMARY KEY NOT NULL,
                kind TEXT NOT NULL,
                label TEXT NOT NULL,
                amount_minor INTEGER NOT NULL,
                tenant_id TEXT NOT NULL,
                store_id TEXT NOT NULL
              )`,
      }),
    );
  });

  afterAll(async () => {
    await db.close();
    (globalThis as { fetch?: unknown }).fetch = originalFetch;
    console.log = originalConsole.log;
    console.info = originalConsole.info;
    console.warn = originalConsole.warn;
    console.error = originalConsole.error;
    console.debug = originalConsole.debug;
  });

  /** Vrai ssi une ligne `business_operation` d'identifiant `id` est persistée (contexte actif). */
  async function operationPersisted(id: string): Promise<boolean> {
    const rows = await db.transaction((tx) =>
      tx.all({
        sql: `SELECT id FROM business_operation WHERE id = ? AND tenant_id = ? AND store_id = ?`,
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

  it('toute opération métier aboutit à une écriture locale, sans appel réseau ni « connexion requise »', async () => {
    let counter = 0;
    const audit = new SqliteAuditLogWriter(db);

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...BUSINESS_KINDS),
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.integer({ min: 1, max: 999_999_999_999 }),
        async (kind, label, amountMinor) => {
          const callsBefore = fetchCalls;
          const outputLenBefore = consoleOutput.length;

          const id = `op-${counter++}`;
          const operation: BusinessOperation = {
            id,
            kind,
            label,
            amountMinor,
            tenantId: CTX.tenantId,
            storeId: CTX.storeId,
          };

          const repo = new BaseRepository<BusinessOperation>(db, operationDef(kind), {
            audit,
            syncEnqueuer: new SqliteSyncEnqueuer(() => 1_700_000_000_001),
          });

          // 1. L'opération aboutit à une écriture locale MALGRÉ le réseau désactivé (Req. 3.6).
          await expect(repo.save(CTX, operation)).resolves.toBeUndefined();
          expect(await operationPersisted(id)).toBe(true);
          expect(await syncEntryPersisted(id)).toBe(true);

          // 2. Aucun appel réseau n'a été déclenché par l'opération (offline-first strict).
          expect(fetchCalls).toBe(callsBefore);

          // 3. Aucun message « connexion requise » / chargement réseau bloquant n'a été émis.
          const newOutput = consoleOutput.slice(outputLenBefore);
          for (const line of newOutput) {
            for (const marker of FORBIDDEN_MARKERS) {
              expect(line).not.toMatch(marker);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );

    // Garde-fou global : sur l'ensemble de la session, le réseau n'a jamais été sollicité.
    expect(fetchCalls).toBe(0);
  });
});
