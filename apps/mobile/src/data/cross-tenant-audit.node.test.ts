/**
 * @jest-environment node
 *
 * Test BASÉ SUR LES PROPRIÉTÉS (fast-check) — couche Data, rejet d'accès cross-tenant + audit.
 *
 * Property 18 : Rejet d'accès cross-tenant + audit.
 *   Pour toute opération ciblant un `tenant_id` ou `store_id` différent du contexte actif,
 *   l'opération est rejetée, aucune donnée n'est modifiée, et une entrée d'audit (utilisateur,
 *   fonction, magasin, horodatage) est enregistrée.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 7.4, 8.4
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js, WASM
 * chargé via `wasmBinary`) : vraies transactions, vraies requêtes paramétrées, aucun simulacre de
 * données. On exerce la garde d'écriture de `BaseRepository.save` avec une entité dont le
 * tenant_id/store_id est ÉTRANGER au contexte actif, puis on vérifie les trois garanties de la
 * propriété : (1) rejet via `CrossTenantAccessError`, (2) aucune mutation persistée, (3) une
 * entrée d'audit `cross_tenant_attempt` (qui/quoi/magasin/quand).
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule fonction de test
 * par propriété de conception.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import {
  AUDIT_LOG_TABLE,
  BaseRepository,
  CrossTenantAccessError,
  SqliteAuditLogWriter,
  type AuditOutcome,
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
// Entité métier minimale de test + sa définition de dépôt (table créée à la volée pour exercer
// la garde d'écriture de `save`).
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

describe("Property 18 — Rejet d'accès cross-tenant + audit (Req. 7.4, 8.4)", () => {
  let db: InMemoryLocalDatabase;
  let repo: BaseRepository<Widget>;
  // Variables mutables injectées dans le dépôt (utilisateur + horloge) afin que chaque itération
  // fast-check puisse contrôler le « qui » et le « quand » de l'entrée d'audit attendue.
  let currentUserId = 'inconnu';
  let currentTime = 0;

  beforeAll(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    // Table métier de test (DDL sans valeur utilisateur).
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
    repo = new BaseRepository<Widget>(db, WIDGET_DEF, {
      audit: new SqliteAuditLogWriter(db),
      getCurrentUserId: () => currentUserId,
      now: () => currentTime,
    });
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    // Repart d'un état propre entre les structures de tests.
    await db.transaction(async (tx) => {
      await tx.run({ sql: `DELETE FROM ${WIDGET_TABLE}` });
      await tx.run({ sql: `DELETE FROM ${AUDIT_LOG_TABLE}` });
    });
  });

  // Feature: mobile-expo-rewrite, Property 18: Rejet d'accès cross-tenant + audit — pour toute
  // opération ciblant un tenant_id ou store_id différent du contexte actif, l'opération est
  // rejetée, aucune donnée n'est modifiée, et une entrée d'audit (utilisateur, fonction, magasin,
  // horodatage) est enregistrée.
  it('rejette toute écriture étrangère, sans mutation, en journalisant un audit (≥100 itérations)', async () => {
    // Jeton non hexadécimal : garantit qu'une valeur dérivée diffère de la valeur d'origine
    // (les identifiants de contexte sont des chaînes hexadécimales).
    const FOREIGN_MARK = 'z';
    const HEX_DIGITS = '0123456789abcdef'.split('');
    const hex = fc
      .array(fc.constantFrom(...HEX_DIGITS), { minLength: 1, maxLength: 16 })
      .map((chars) => chars.join(''));

    await fc.assert(
      fc.asyncProperty(
        fc.record({
          ctxTenant: hex,
          ctxStore: hex,
          // Identité du tiers légitime déjà présent (pour prouver l'absence de mutation).
          seedId: hex,
          seedLabel: fc.string(),
          // Entité étrangère que l'on tentera d'écrire.
          foreignId: hex,
          foreignLabel: fc.string(),
          // Quel champ rend l'entité étrangère (tenant, store, ou les deux).
          diffMode: fc.constantFrom('tenant', 'store', 'both'),
          userId: fc.string({ minLength: 1, maxLength: 24 }),
          at: fc.integer({ min: 1, max: 4_102_444_800_000 }),
        }),
        async (s) => {
          const ctx: TenantContext = { tenantId: s.ctxTenant, storeId: s.ctxStore };
          const foreignTenant =
            s.diffMode === 'tenant' || s.diffMode === 'both'
              ? `${s.ctxTenant}${FOREIGN_MARK}`
              : s.ctxTenant;
          const foreignStore =
            s.diffMode === 'store' || s.diffMode === 'both'
              ? `${s.ctxStore}${FOREIGN_MARK}`
              : s.ctxStore;
          const foreign: Widget = {
            id: s.foreignId,
            label: s.foreignLabel,
            tenantId: foreignTenant,
            storeId: foreignStore,
          };

          // État de départ propre + un enregistrement légitime du contexte actif.
          currentUserId = s.userId;
          currentTime = s.at;
          await db.transaction(async (tx) => {
            await tx.run({ sql: `DELETE FROM ${WIDGET_TABLE}` });
            await tx.run({ sql: `DELETE FROM ${AUDIT_LOG_TABLE}` });
          });
          const seed: Widget = {
            id: s.seedId,
            label: s.seedLabel,
            tenantId: ctx.tenantId,
            storeId: ctx.storeId,
          };
          // Le seed peut entrer en collision d'id avec l'entité étrangère : on ne sème que s'il
          // s'agit d'un id distinct, afin que la « non-mutation » soit observable sans ambiguïté.
          const seeded = s.seedId !== s.foreignId;
          if (seeded) {
            await repo.save(ctx, seed);
          }

          // 1) L'opération est REJETÉE.
          await expect(repo.save(ctx, foreign)).rejects.toBeInstanceOf(CrossTenantAccessError);

          // 2) AUCUNE mutation : la table métier est inchangée (l'entité étrangère est absente,
          //    et l'enregistrement légitime éventuel est préservé tel quel).
          const rows = await db.transaction((tx) =>
            tx.all<{ id: string; label: string; tenant_id: string; store_id: string }>({
              sql: `SELECT id, label, tenant_id, store_id FROM ${WIDGET_TABLE} ORDER BY id`,
            }),
          );
          expect(
            rows.find((r) => r.id === s.foreignId && r.tenant_id === foreignTenant),
          ).toBeUndefined();
          if (seeded) {
            expect(rows).toHaveLength(1);
            expect(rows[0]).toEqual({
              id: seed.id,
              label: seed.label,
              tenant_id: seed.tenantId,
              store_id: seed.storeId,
            });
          } else {
            expect(rows).toHaveLength(0);
          }

          // 3) Une entrée d'AUDIT (utilisateur, fonction, magasin, horodatage) est enregistrée.
          const audit = await db.transaction((tx) =>
            tx.all<{
              user_id: string;
              fn: string;
              store_id: string;
              tenant_id: string;
              at: number;
              outcome: AuditOutcome;
            }>({
              sql: `SELECT user_id, fn, store_id, tenant_id, at, outcome
                    FROM ${AUDIT_LOG_TABLE}
                    WHERE outcome = ?`,
              params: ['cross_tenant_attempt'],
            }),
          );
          expect(audit).toHaveLength(1);
          expect(audit[0]).toEqual({
            user_id: s.userId, // QUI
            fn: `${WIDGET_TABLE}.save`, // QUOI
            store_id: ctx.storeId, // MAGASIN (contexte actif)
            tenant_id: ctx.tenantId,
            at: s.at, // HORODATAGE
            outcome: 'cross_tenant_attempt',
          });
        },
      ),
      { numRuns: 200 },
    );
  });
});
