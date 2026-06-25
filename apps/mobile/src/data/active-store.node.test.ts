/**
 * @jest-environment node
 *
 * Tests d'intégration — changement de magasin actif et ajout de magasin (couche Data, tâche 11.5).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 7.2 : changement de magasin actif → rechargement des données filtrées par le store_id
 *           sélectionné en ≤ 1 000 ms.
 *   - 7.5 : ajout d'un magasin réservé au Role_Patron, uniquement si le gating l'autorise.
 *   - 7.6 : si le gating refuse, état conservé inchangé + message « limite atteinte ».
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (tables `store`, `employee`,
 * `audit_log`). Aucun simulacre de données.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { runMigrations } from './migrations';
import {
  BaseRepository,
  SqliteAuditLogWriter,
  type TenantContext,
} from './repository';
import type { SqlRow } from './local-database';
import { RbacGuard } from './rbac-guard';
import {
  ActiveStoreService,
  ACTIVE_STORE_RELOAD_BUDGET_MS,
  INVALID_STORE_NAME_MESSAGE,
  NOT_PATRON_STORE_MESSAGE,
  STORE_NOT_FOUND_MESSAGE,
} from './active-store';
import { EMPLOYEE_DEF, type StoredEmployee } from './employee-service';
import type { Role } from '../domain/rbac';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const TENANT = 'boss-1';

async function readAudit(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM audit_log` }));
}

describe('ActiveStoreService — multi-magasins (tâche 11.5)', () => {
  let db: InMemoryLocalDatabase;
  let service: ActiveStoreService;
  let employees: BaseRepository<StoredEmployee>;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const guard = new RbacGuard({
      audit,
      getCurrentUserId: () => 'user-1',
      now: () => 1_700_000_000_000,
    });
    employees = new BaseRepository<StoredEmployee>(db, EMPLOYEE_DEF, { audit });

    let storeSeq = 0;
    let clock = 1_700_000_000_000;
    service = new ActiveStoreService({
      db,
      guard,
      reloadables: { employees },
      idFactory: () => `store-${++storeSeq}`,
      now: () => ++clock,
    });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('ajout de magasin (Req. 7.5, 7.6)', () => {
    it('autorise le Role_Patron à ajouter un magasin quand le gating le permet (pro)', async () => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const result = await service.addStore(ctx, ['owner'], 'pro', 'Magasin Centre');
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.store.name).toBe('Magasin Centre');
        // Un magasin se référence lui-même (store_id == id).
        expect(result.store.storeId).toBe(result.store.id);
        expect(result.store.tenantId).toBe(TENANT);
      }
      expect(await service.countStores(TENANT)).toBe(1);
    });

    const nonPatronRoles: ReadonlyArray<readonly Role[]> = [
      ['cashier'],
      ['manager'],
      ['stock_keeper'],
      ['accountant'],
      ['sales_rep'],
      [],
    ];

    it.each(nonPatronRoles)('refuse l’ajout par un rôle non-patron (%s), audité', async (...roles) => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const result = await service.addStore(ctx, roles as Role[], 'enterprise', 'Magasin X');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('forbidden');
        expect(result.message).toBe(NOT_PATRON_STORE_MESSAGE);
      }
      // Aucune écriture.
      expect(await service.countStores(TENANT)).toBe(0);
      // Refus journalisé en audit denied_rbac (Req. 8.4).
      const audit = await readAudit(db);
      expect(
        audit.some((e) => e['outcome'] === 'denied_rbac' && e['fn'] === 'manage_stores'),
      ).toBe(true);
    });

    it('rejette un nom de magasin vide sans persister', async () => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const result = await service.addStore(ctx, ['owner'], 'pro', '   ');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('validation');
        expect(result.message).toBe(INVALID_STORE_NAME_MESSAGE);
      }
      expect(await service.countStores(TENANT)).toBe(0);
    });

    it('bloque l’ajout au-delà de la limite du palier (Free=1) et conserve l’état (Req. 7.6)', async () => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const first = await service.addStore(ctx, ['owner'], 'free', 'Magasin Unique');
      expect(first.ok).toBe(true);
      expect(await service.countStores(TENANT)).toBe(1);

      const second = await service.addStore(ctx, ['owner'], 'free', 'Magasin Interdit');
      expect(second.ok).toBe(false);
      if (!second.ok && second.reason === 'subscription_limit') {
        expect(second.requiredTier).toBe('pro');
        expect(second.message.toLowerCase()).toContain('limite de magasins atteinte');
      } else {
        throw new Error('attendu : refus subscription_limit');
      }
      // État conservé inchangé : toujours un seul magasin.
      expect(await service.countStores(TENANT)).toBe(1);
      const stores = await service.listStores(TENANT);
      expect(stores.map((s) => s.name)).toEqual(['Magasin Unique']);
    });

    it('autorise jusqu’à 5 magasins en Pro puis bloque le 6e', async () => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      for (let i = 1; i <= 5; i++) {
        const r = await service.addStore(ctx, ['owner'], 'pro', `Magasin ${i}`);
        expect(r.ok).toBe(true);
      }
      expect(await service.countStores(TENANT)).toBe(5);
      const sixth = await service.addStore(ctx, ['super_admin'], 'pro', 'Magasin 6');
      expect(sixth.ok).toBe(false);
      if (!sixth.ok && sixth.reason === 'subscription_limit') {
        expect(sixth.requiredTier).toBe('enterprise');
      } else {
        throw new Error('attendu : refus subscription_limit');
      }
      expect(await service.countStores(TENANT)).toBe(5);
    });
  });

  describe('changement de magasin actif (Req. 7.2)', () => {
    beforeEach(async () => {
      const ctx: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      await service.addStore(ctx, ['owner'], 'enterprise', 'Boutique A'); // store-1
      await service.addStore(ctx, ['owner'], 'enterprise', 'Boutique B'); // store-2

      // Données employés dans chaque magasin (pour vérifier le filtrage au rechargement).
      const ctxA: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const ctxB: TenantContext = { tenantId: TENANT, storeId: 'store-2' };
      await employees.save(ctxA, {
        id: 'emp-a', name: 'Alice', rolesByStore: { 'store-1': 'cashier' },
        tenantId: TENANT, storeId: 'store-1',
      });
      await employees.save(ctxB, {
        id: 'emp-b', name: 'Bob', rolesByStore: { 'store-2': 'manager' },
        tenantId: TENANT, storeId: 'store-2',
      });
    });

    it('recharge uniquement les données du magasin sélectionné, en ≤ 1 000 ms', async () => {
      const switched = await service.switchActiveStore(TENANT, 'store-2');
      expect(switched.ok).toBe(true);
      if (!switched.ok) return;

      expect(switched.reload.context).toEqual({ tenantId: TENANT, storeId: 'store-2' });
      expect(switched.reload.store.name).toBe('Boutique B');
      const reloaded = switched.reload.data['employees'] ?? [];
      expect(reloaded).toHaveLength(1);
      expect((reloaded[0] as StoredEmployee).name).toBe('Bob');
      expect(switched.reload.elapsedMs).toBeLessThanOrEqual(ACTIVE_STORE_RELOAD_BUDGET_MS);
    });

    it('renvoie not_found pour un magasin inexistant pour ce tenant', async () => {
      const switched = await service.switchActiveStore(TENANT, 'store-inexistant');
      expect(switched.ok).toBe(false);
      if (!switched.ok) {
        expect(switched.reason).toBe('not_found');
        expect(switched.message).toBe(STORE_NOT_FOUND_MESSAGE);
      }
    });

    it('renvoie not_found pour un magasin d’un autre tenant (isolation)', async () => {
      const otherCtx: TenantContext = { tenantId: 'boss-2', storeId: 'store-x' };
      await service.addStore(otherCtx, ['owner'], 'enterprise', 'Boutique Autre');
      // store-3 appartient à boss-2 ; boss-1 ne doit pas pouvoir basculer dessus.
      const switched = await service.switchActiveStore(TENANT, 'store-3');
      expect(switched.ok).toBe(false);
    });
  });

  describe('listStores / countStores (isolation par tenant)', () => {
    it('ne liste que les magasins du tenant', async () => {
      const ctxA: TenantContext = { tenantId: TENANT, storeId: 'store-1' };
      const ctxOther: TenantContext = { tenantId: 'boss-2', storeId: 'store-x' };
      await service.addStore(ctxA, ['owner'], 'enterprise', 'A1');
      await service.addStore(ctxA, ['owner'], 'enterprise', 'A2');
      await service.addStore(ctxOther, ['owner'], 'enterprise', 'Autre');

      expect(await service.countStores(TENANT)).toBe(2);
      const stores = await service.listStores(TENANT);
      expect(stores.map((s) => s.name)).toEqual(['A1', 'A2']);
    });
  });
});
