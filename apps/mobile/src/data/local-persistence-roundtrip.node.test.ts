/**
 * @jest-environment node
 *
 * Test de propriété — Round-trip de persistance locale (couche Data).
 *
 * Property 1 : Round-trip de persistance locale.
 *   Pour toute entité métier valide (vente, dépense, approvisionnement, client, crédit, produit),
 *   son écriture dans `LocalDatabase` puis sa relecture renvoie une entité équivalente, y compris
 *   après redémarrage simulé.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 3.1
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies requêtes paramétrées, vraies transactions, aucun simulacre de données. On enregistre des
 * entités métier valides via `BaseRepository.save` (chemin de production), puis on vérifie que
 * `findById`/`findAll` renvoient des entités ÉQUIVALENTES — d'abord sur la base vivante, puis
 * après un REDÉMARRAGE SIMULÉ : on exporte l'image binaire de la base (`exportSnapshot`), on ferme
 * l'instance, et on rouvre une nouvelle `InMemoryLocalDatabase` sur les MÊMES octets (comme une
 * app/un appareil qui redémarre). Les entités relues doivent rester identiques (Req. 3.1).
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule fonction de test
 * par propriété de conception.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import type { SqlJsStatic } from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

import { InMemoryLocalDatabase, type SqlJsInitFn } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import {
  BaseRepository,
  SqliteAuditLogWriter,
  type RepositoryDefinition,
  type TenantContext,
  type TenantScoped,
} from './repository';

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
// On charge les octets du `.wasm` et on les fournit via `wasmBinary` : l'instanciation se fait
// depuis le buffer, indépendamment de l'environnement Jest (fetch navigateur vs fs Node).
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

// Le redémarrage simulé rouvre une nouvelle base par itération. Pour éviter de recompiler le
// module WASM à chaque réouverture, on mémoïse l'initialisation de sql.js (le `.wasm` est
// compilé une seule fois ; chaque base reste un `new SQL.Database(...)` distinct et isolé).
let cachedSqlJs: Promise<SqlJsStatic> | null = null;
const memoizedInit: SqlJsInitFn = (config) => {
  if (!cachedSqlJs) {
    cachedSqlJs = (initSqlJs as unknown as SqlJsInitFn)(config);
  }
  return cachedSqlJs;
};

// ---------------------------------------------------------------------------------------------
// Entité métier représentative (type « vente ») + sa définition de dépôt.
//
// Modèle volontairement représentatif d'une entité métier OHADA : un montant en UNITÉS MINEURES
// entières (jamais de flottant), un code devise ISO 4217, une quantité entière, un libellé, un
// horodatage. Toute table d'entité métier porte le double contexte (tenant_id ET store_id) et est
// indexée sur `(tenant_id, store_id)` (design.md § Data Models).
// ---------------------------------------------------------------------------------------------

/** Entité métier de test (montant en unités mineures entières + devise ISO 4217). */
interface SaleRecord extends TenantScoped {
  readonly id: string;
  readonly label: string;
  readonly amountMinor: number; // entier 1..999_999_999_999 (jamais de flottant)
  readonly currency: string; // ISO 4217, 3 lettres
  readonly quantity: number; // entier 1..999_999
  readonly createdAt: number; // epoch ms
}

const SALE_TABLE = 'sale_record';

const SALE_DEF: RepositoryDefinition<SaleRecord> = {
  tableName: SALE_TABLE,
  idOf: (s) => s.id,
  toRow: (s) => ({
    id: s.id,
    label: s.label,
    amount_minor: s.amountMinor,
    currency: s.currency,
    quantity: s.quantity,
    created_at: s.createdAt,
    tenant_id: s.tenantId,
    store_id: s.storeId,
  }),
  fromRow: (row) => ({
    id: String(row['id']),
    label: String(row['label']),
    amountMinor: Number(row['amount_minor']),
    currency: String(row['currency']),
    quantity: Number(row['quantity']),
    createdAt: Number(row['created_at']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

const CREATE_SALE_TABLE = `CREATE TABLE IF NOT EXISTS ${SALE_TABLE} (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  tenant_id TEXT NOT NULL,
  store_id TEXT NOT NULL
)`;

const CREATE_SALE_INDEX = `CREATE INDEX IF NOT EXISTS idx_${SALE_TABLE}_tenant_store
  ON ${SALE_TABLE} (tenant_id, store_id)`;

// ---------------------------------------------------------------------------------------------
// Générateurs : un contexte actif + un lot d'entités métier valides DANS ce contexte.
//
// `BaseRepository.save` refuse (garde cross-tenant) toute entité dont le tenant_id/store_id
// diffère du contexte actif. On génère donc d'abord les champs « métier » des entités, puis on
// les rattache au contexte actif tiré au sort (cas nominal de persistance d'une opération validée).
// ---------------------------------------------------------------------------------------------

const TENANT_POOL = ['boss-1', 'boss-2', 'boss-3'] as const;
const STORE_POOL = ['store-1', 'store-2', 'store-3'] as const;
const CURRENCY_POOL = ['CDF', 'USD', 'EUR', 'XAF'] as const;

const contextArb: fc.Arbitrary<TenantContext> = fc.record({
  tenantId: fc.constantFrom(...TENANT_POOL),
  storeId: fc.constantFrom(...STORE_POOL),
});

/** Champs métier d'une entité (hors double contexte, ajouté ensuite selon le contexte actif). */
interface SaleDraft {
  readonly id: string;
  readonly label: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly quantity: number;
  readonly createdAt: number;
}

const saleDraftArb: fc.Arbitrary<SaleDraft> = fc.record({
  id: fc.uuid(),
  label: fc.string({ maxLength: 40 }),
  amountMinor: fc.integer({ min: 1, max: 999_999_999_999 }),
  currency: fc.constantFrom(...CURRENCY_POOL),
  quantity: fc.integer({ min: 1, max: 999_999 }),
  createdAt: fc.integer({ min: 0, max: 4_102_444_800_000 }), // epoch ms (jusqu'en ~2100)
});

/** Lot d'ébauches (1..10), dédupliqué par `id` (clé primaire). */
const draftsArb: fc.Arbitrary<readonly SaleDraft[]> = fc
  .array(saleDraftArb, { minLength: 1, maxLength: 10 })
  .map((drafts) => {
    const byId = new Map<string, SaleDraft>();
    for (const draft of drafts) {
      byId.set(draft.id, draft);
    }
    return [...byId.values()];
  });

/** Compare deux entités champ à champ (équivalence stricte de round-trip). */
function expectEquivalent(actual: SaleRecord | null, expected: SaleRecord): void {
  expect(actual).not.toBeNull();
  expect(actual).toEqual(expected);
}

/** Trie un lot d'entités par `id` (comparaison ensembliste déterministe). */
function sortById(records: readonly SaleRecord[]): SaleRecord[] {
  return [...records].sort((a, b) => a.id.localeCompare(b.id));
}

describe('Round-trip de persistance locale (Property 1)', () => {
  let db: InMemoryLocalDatabase;
  let repo: BaseRepository<SaleRecord>;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(memoizedInit, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => tx.run({ sql: CREATE_SALE_TABLE }));
    await db.transaction((tx) => tx.run({ sql: CREATE_SALE_INDEX }));
    repo = new BaseRepository<SaleRecord>(db, SALE_DEF, {
      audit: new SqliteAuditLogWriter(db),
    });
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 1: Round-trip de persistance locale
  it('save() puis findById/findAll renvoient une entité équivalente, y compris après redémarrage simulé', async () => {
    await fc.assert(
      fc.asyncProperty(draftsArb, contextArb, async (drafts, ctx) => {
        // Table vierge à chaque itération (le moteur en mémoire est réutilisé entre runs).
        await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${SALE_TABLE}` }));

        // Rattache chaque ébauche au contexte actif (entité métier valide à persister).
        const entities: SaleRecord[] = drafts.map((draft) => ({
          ...draft,
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
        }));

        // Écriture via le chemin de production (`save`) : entité persistée en local.
        for (const entity of entities) {
          await repo.save(ctx, entity);
        }

        const expectedSorted = sortById(entities);

        // --- Relecture sur la base VIVANTE : findAll renvoie exactement le lot enregistré.
        const live = await repo.findAll(ctx);
        expect(sortById(live)).toEqual(expectedSorted);
        // findById renvoie chaque entité à l'identique.
        for (const entity of entities) {
          expectEquivalent(await repo.findById(ctx, entity.id), entity);
        }

        // --- REDÉMARRAGE SIMULÉ : exporter l'image binaire, fermer, rouvrir sur les mêmes octets.
        const snapshot = db.exportSnapshot();
        const reopened = new InMemoryLocalDatabase(memoizedInit, sqlJsConfig, snapshot);
        await reopened.open(VALID_KEY);
        try {
          const repoAfterRestart = new BaseRepository<SaleRecord>(reopened, SALE_DEF, {
            audit: new SqliteAuditLogWriter(reopened),
          });

          // La persistance survit au redémarrage : mêmes entités, équivalentes (Req. 3.1).
          const afterRestart = await repoAfterRestart.findAll(ctx);
          expect(sortById(afterRestart)).toEqual(expectedSorted);
          for (const entity of entities) {
            expectEquivalent(await repoAfterRestart.findById(ctx, entity.id), entity);
          }
        } finally {
          await reopened.close();
        }
      }),
      { numRuns: 200 },
    );
  });
});
