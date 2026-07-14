/**
 * @jest-environment node
 *
 * Test de propriété — Isolation multi-tenant double niveau (couche Data).
 *
 * Property 17 : Isolation multi-tenant double niveau.
 *   Pour tout jeu de données (incluant des lignes d'autres tenants/magasins) et tout
 *   `TenantContext` actif, l'ensemble des éléments retournés par une lecture/requête ne contient
 *   que des éléments dont `tenant_id` == contexte.tenantId ET `store_id` == contexte.storeId.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 7.1, 7.3, 16.7
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies requêtes paramétrées, vraies transactions, aucun simulacre de données. On insère
 * directement des lignes appartenant à des tenants/magasins variés (y compris étrangers au
 * contexte actif), puis on vérifie que `findAll`/`findById` du dépôt générique ne renvoient
 * QUE les lignes du double contexte actif — ni plus (pas de fuite), ni moins (pas de sur-filtrage).
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule fonction de test
 * par propriété de conception.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

import { InMemoryLocalDatabase } from './in-memory-database';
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

// ---------------------------------------------------------------------------------------------
// Entité métier minimale de test + sa définition de dépôt (table créée à la volée).
// ---------------------------------------------------------------------------------------------

/** Enregistrement de test portant le double contexte (tenant_id ET store_id). */
interface Widget extends TenantScoped {
  readonly id: string;
  readonly label: string;
}

const WIDGET_TABLE = 'widget';

const WIDGET_DEF: RepositoryDefinition<Widget> = {
  tableName: WIDGET_TABLE,
  idOf: (w) => w.id,
  toRow: (w) => ({ id: w.id, label: w.label, tenant_id: w.tenantId, store_id: w.storeId }),
  fromRow: (row) => ({
    id: String(row['id']),
    label: String(row['label']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

// ---------------------------------------------------------------------------------------------
// Générateurs : jeux de données « mixtes » (plusieurs tenants/magasins) + contexte actif.
// ---------------------------------------------------------------------------------------------

// Petits réservoirs d'identifiants pour garantir des collisions/recouvrements entre le contexte
// actif et les lignes générées (sinon l'isolation serait trivialement vérifiée par non-recouvrement).
const TENANT_POOL = ['boss-1', 'boss-2', 'boss-3'] as const;
const STORE_POOL = ['store-1', 'store-2', 'store-3'] as const;

const rowArb: fc.Arbitrary<Widget> = fc.record({
  id: fc.uuid(),
  label: fc.string({ maxLength: 24 }),
  tenantId: fc.constantFrom(...TENANT_POOL),
  storeId: fc.constantFrom(...STORE_POOL),
});

/** Jeu de données mixte (1..30 lignes), dédupliqué par `id` (clé primaire). */
const datasetArb: fc.Arbitrary<readonly Widget[]> = fc
  .array(rowArb, { minLength: 1, maxLength: 30 })
  .map((rows) => {
    const byId = new Map<string, Widget>();
    for (const row of rows) {
      byId.set(row.id, row);
    }
    return [...byId.values()];
  });

/** Contexte actif tiré des mêmes réservoirs (recouvre potentiellement le jeu de données). */
const contextArb: fc.Arbitrary<TenantContext> = fc.record({
  tenantId: fc.constantFrom(...TENANT_POOL),
  storeId: fc.constantFrom(...STORE_POOL),
});

/** Clé composite identifiant le double contexte d'une ligne. */
function scopeKey(scoped: TenantScoped): string {
  return `${scoped.tenantId}::${scoped.storeId}`;
}

describe('Isolation multi-tenant double niveau (Property 17)', () => {
  let db: InMemoryLocalDatabase;
  let repo: BaseRepository<Widget>;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE TABLE IF NOT EXISTS ${WIDGET_TABLE} (
                id TEXT PRIMARY KEY NOT NULL,
                label TEXT NOT NULL,
                tenant_id TEXT NOT NULL,
                store_id TEXT NOT NULL
              )`,
      }),
    );
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE INDEX IF NOT EXISTS idx_${WIDGET_TABLE}_tenant_store
              ON ${WIDGET_TABLE} (tenant_id, store_id)`,
      }),
    );
    repo = new BaseRepository<Widget>(db, WIDGET_DEF, {
      audit: new SqliteAuditLogWriter(db),
    });
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 17: Isolation multi-tenant double niveau
  it('findAll/findById ne renvoient QUE les lignes du contexte actif (tenant_id ET store_id)', async () => {
    await fc.assert(
      fc.asyncProperty(datasetArb, contextArb, async (dataset, ctx) => {
        // Table vierge à chaque itération (le moteur en mémoire est réutilisé entre runs).
        await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${WIDGET_TABLE}` }));

        // Insertion DIRECTE et paramétrée des lignes mixtes (y compris des tenants/magasins
        // étrangers). On contourne volontairement `save()` — dont la garde refuse l'écriture
        // d'entités étrangères — afin de simuler des données préexistantes de plusieurs tenants.
        await db.transaction(async (tx) => {
          for (const row of dataset) {
            await tx.run({
              sql: `INSERT INTO ${WIDGET_TABLE} (id, label, tenant_id, store_id)
                    VALUES (?, ?, ?, ?)`,
              params: [row.id, row.label, row.tenantId, row.storeId],
            });
          }
        });

        // Ensemble attendu : exactement les lignes du double contexte actif.
        const activeKey = scopeKey(ctx);
        const expected = dataset.filter((row) => scopeKey(row) === activeKey);
        const expectedIds = new Set(expected.map((row) => row.id));

        // --- findAll : aucune fuite (toutes du contexte) ET complétude (toutes celles du contexte).
        const all = await repo.findAll(ctx);
        for (const row of all) {
          expect(row.tenantId).toBe(ctx.tenantId);
          expect(row.storeId).toBe(ctx.storeId);
        }
        expect(new Set(all.map((row) => row.id))).toEqual(expectedIds);

        // --- findById : une ligne du contexte est retrouvée ; une ligne étrangère renvoie null.
        for (const row of dataset) {
          const found = await repo.findById(ctx, row.id);
          if (scopeKey(row) === activeKey) {
            expect(found).not.toBeNull();
            expect(found?.id).toBe(row.id);
            expect(found?.tenantId).toBe(ctx.tenantId);
            expect(found?.storeId).toBe(ctx.storeId);
          } else {
            // Donnée d'un autre tenant/magasin : exclue de toute lecture (Req. 7.3).
            expect(found).toBeNull();
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
