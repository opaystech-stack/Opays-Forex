/**
 * @jest-environment node
 *
 * Tests unitaires (exemples) de la garde RBAC — `data/rbac-guard.ts`.
 *
 * Vérifie l'effet de bord d'audit sur refus (Req. 8.4) contre un VRAI moteur SQLite en mémoire
 * (`InMemoryLocalDatabase`, sql.js) avec le VRAI `SqliteAuditLogWriter` : aucune simulation de
 * données. On contrôle qu'un refus :
 *   - renvoie `false` (ou lève `RbacDeniedError`), sans exécuter d'action,
 *   - écrit exactement une entrée d'audit `denied_rbac` (utilisateur, fonction, magasin, horodatage),
 * et qu'une autorisation n'écrit AUCUNE entrée d'audit.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 8.2, 8.3, 8.4, 8.5
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { runMigrations } from './migrations';
import {
  AUDIT_LOG_TABLE,
  SqliteAuditLogWriter,
  type AuditOutcome,
  type TenantContext,
} from './repository';
import { RbacDeniedError, RbacGuard } from './rbac-guard';
import type { Role } from '../domain/rbac';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

type AuditRow = {
  user_id: string;
  fn: string;
  store_id: string;
  tenant_id: string;
  at: number;
  outcome: AuditOutcome;
};

describe('RbacGuard — décision + audit (Req. 8.2, 8.4)', () => {
  let db: InMemoryLocalDatabase;
  let guard: RbacGuard;
  let currentUserId = 'inconnu';
  let currentTime = 0;
  const ctx: TenantContext = { tenantId: 'tenant-1', storeId: 'store-1' };

  beforeAll(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    guard = new RbacGuard({
      audit: new SqliteAuditLogWriter(db),
      getCurrentUserId: () => currentUserId,
      now: () => currentTime,
    });
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${AUDIT_LOG_TABLE}` }));
  });

  async function readAudit(): Promise<AuditRow[]> {
    return db.transaction((tx) =>
      tx.all<AuditRow>({
        sql: `SELECT user_id, fn, store_id, tenant_id, at, outcome FROM ${AUDIT_LOG_TABLE}`,
      }),
    );
  }

  it("autorise sans journaliser lorsqu'un rôle accorde la fonction", async () => {
    currentUserId = 'user-allowed';
    currentTime = 1000;
    const allowed = await guard.isAllowed(ctx, ['cashier'], 'pos_sale');
    expect(allowed).toBe(true);
    expect(await readAudit()).toHaveLength(0);
  });

  it('refuse et journalise une entrée denied_rbac (qui/quoi/magasin/quand)', async () => {
    currentUserId = 'user-denied';
    currentTime = 2_000;
    const allowed = await guard.isAllowed(ctx, ['cashier'], 'view_margins');
    expect(allowed).toBe(false);

    const audit = await readAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toEqual({
      user_id: 'user-denied',
      fn: 'view_margins',
      store_id: 'store-1',
      tenant_id: 'tenant-1',
      at: 2_000,
      outcome: 'denied_rbac',
    });
  });

  it('refuse par défaut (aucun rôle) et journalise', async () => {
    currentUserId = 'user-empty';
    currentTime = 3_000;
    const allowed = await guard.isAllowed(ctx, [], 'pos_sale');
    expect(allowed).toBe(false);
    const audit = await readAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.outcome).toBe('denied_rbac');
    expect(audit[0]?.fn).toBe('pos_sale');
  });

  it('authorize() lève RbacDeniedError sur refus (après audit) et ne lève pas si autorisé', async () => {
    currentUserId = 'user-x';
    currentTime = 4_000;
    await expect(guard.authorize(ctx, ['stock_keeper'], 'view_margins')).rejects.toBeInstanceOf(
      RbacDeniedError,
    );
    expect(await readAudit()).toHaveLength(1);

    await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${AUDIT_LOG_TABLE}` }));
    await expect(guard.authorize(ctx, ['stock_keeper'], 'manage_stock')).resolves.toBeUndefined();
    expect(await readAudit()).toHaveLength(0);
  });
});

describe('RbacGuard — recalcul au changement de magasin actif (Req. 8.3)', () => {
  let db: InMemoryLocalDatabase;
  let guard: RbacGuard;

  const rolesByStore: Record<string, Role> = {
    'store-1': 'cashier',
    'store-2': 'manager',
  };

  beforeAll(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    guard = new RbacGuard({
      audit: new SqliteAuditLogWriter(db),
      getCurrentUserId: () => 'user-multi',
      now: () => 9_000,
    });
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${AUDIT_LOG_TABLE}` }));
  });

  it('autorise view_margins sur le magasin manager, le refuse sur le magasin caissier', async () => {
    const ctxStore2: TenantContext = { tenantId: 'tenant-1', storeId: 'store-2' };
    const ctxStore1: TenantContext = { tenantId: 'tenant-1', storeId: 'store-1' };

    expect(
      await guard.isAllowedForActiveStore(ctxStore2, rolesByStore, 'view_margins'),
    ).toBe(true);

    expect(
      await guard.isAllowedForActiveStore(ctxStore1, rolesByStore, 'view_margins'),
    ).toBe(false);

    // Un seul refus journalisé, portant le store_id du magasin actif au moment du refus.
    const audit = await db.transaction((tx) =>
      tx.all<AuditRow>({
        sql: `SELECT user_id, fn, store_id, tenant_id, at, outcome FROM ${AUDIT_LOG_TABLE}`,
      }),
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]?.store_id).toBe('store-1');
    expect(audit[0]?.outcome).toBe('denied_rbac');
  });
});
