/**
 * @jest-environment node
 *
 * Tests d'intégration — gestion des fiches employés (couche Data, tâche 10.4).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 8.6 : seul le Role_Patron (owner / super_admin) peut créer/modifier une fiche employé.
 *   - 8.7 : attribution d'un rôle par magasin parmi les 7 rôles RBAC.
 *   - 8.8 : rejet d'une création incomplète, données conservées, champ fautif nommé (FR).
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (table `employee` + `audit_log`).
 * Aucun simulacre de données. Le test de propriété nommé (Property 21) relève de la tâche 10.5.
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
  EMPLOYEE_DEF,
  EMPLOYEE_NOT_FOUND_MESSAGE,
  EmployeeService,
  NOT_PATRON_MESSAGE,
  type StoredEmployee,
} from './employee-service';
import type { Role } from '../domain/rbac';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

/** Lit l'intégralité du journal d'audit (immuable) pour les assertions de refus. */
async function readAudit(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM audit_log` }));
}

describe('EmployeeService — gestion des fiches employés (tâche 10.4)', () => {
  let db: InMemoryLocalDatabase;
  let service: EmployeeService;
  let guard: RbacGuard;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `emp-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    guard = new RbacGuard({ audit, getCurrentUserId: () => 'user-1', now: () => 1_700_000_000_000 });
    const repository = new BaseRepository<StoredEmployee>(db, EMPLOYEE_DEF, { audit });
    service = new EmployeeService({ repository, guard, idFactory });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('autorisation Role_Patron (Req. 8.6)', () => {
    const patronRoles: ReadonlyArray<readonly Role[]> = [['owner'], ['super_admin']];

    it.each(patronRoles)('autorise la création par le Role_Patron (%s)', async (...roles) => {
      const result = await service.createEmployee(CTX, roles as Role[], {
        name: 'Aline',
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(result.ok).toBe(true);
      const stored = await service.listEmployees(CTX);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.name).toBe('Aline');
    });

    const nonPatronRoles: ReadonlyArray<readonly Role[]> = [
      ['cashier'],
      ['manager'],
      ['stock_keeper'],
      ['accountant'],
      ['sales_rep'],
      [],
    ];

    it.each(nonPatronRoles)('refuse la création par un rôle non-patron (%s)', async (...roles) => {
      const result = await service.createEmployee(CTX, roles as Role[], {
        name: 'Aline',
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('forbidden');
        expect(result.message).toBe(NOT_PATRON_MESSAGE);
      }
      // Aucune écriture : la table reste vide.
      expect(await service.listEmployees(CTX)).toHaveLength(0);
      // Le refus est journalisé en audit denied_rbac (Req. 8.4).
      const audit = await readAudit(db);
      expect(audit.some((e) => e['outcome'] === 'denied_rbac' && e['fn'] === 'manage_employees')).toBe(true);
    });
  });

  describe('validation (Req. 8.7, 8.8)', () => {
    it('rejette une création sans nom en nommant le champ, sans persister', async () => {
      const result = await service.createEmployee(CTX, ['owner'], {
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('validation');
        if (result.reason === 'validation') {
          expect(result.field).toBe('nom');
        }
      }
      expect(await service.listEmployees(CTX)).toHaveLength(0);
    });

    it('rejette un rôle hors des 7 rôles reconnus, sans persister', async () => {
      const result = await service.createEmployee(CTX, ['owner'], {
        name: 'Paul',
        rolesByStore: { 'store-1': 'patron' as unknown as Role },
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('rolesByStore');
      }
      expect(await service.listEmployees(CTX)).toHaveLength(0);
    });

    it('persiste un rôle par magasin parmi les 7 rôles et le relit à l’identique', async () => {
      const result = await service.createEmployee(CTX, ['owner'], {
        name: 'Multi',
        rolesByStore: { 'store-1': 'manager', 'store-2': 'stock_keeper' },
      });
      expect(result.ok).toBe(true);
      const [stored] = await service.listEmployees(CTX);
      expect(stored?.rolesByStore).toEqual({ 'store-1': 'manager', 'store-2': 'stock_keeper' });
    });
  });

  describe('modification (Req. 8.6)', () => {
    it('modifie une fiche existante (nom + rôles)', async () => {
      const created = await service.createEmployee(CTX, ['owner'], {
        name: 'Avant',
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const updated = await service.updateEmployee(CTX, ['owner'], created.employee.id, {
        name: 'Après',
        rolesByStore: { 'store-1': 'manager' },
      });
      expect(updated.ok).toBe(true);

      const [stored] = await service.listEmployees(CTX);
      expect(stored?.id).toBe(created.employee.id);
      expect(stored?.name).toBe('Après');
      expect(stored?.rolesByStore).toEqual({ 'store-1': 'manager' });
    });

    it('refuse la modification d’une fiche introuvable', async () => {
      const result = await service.updateEmployee(CTX, ['owner'], 'inconnu', {
        name: 'X',
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('not_found');
        expect(result.message).toBe(EMPLOYEE_NOT_FOUND_MESSAGE);
      }
    });

    it('refuse la modification par un rôle non-patron', async () => {
      const created = await service.createEmployee(CTX, ['owner'], {
        name: 'Avant',
        rolesByStore: { 'store-1': 'cashier' },
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const result = await service.updateEmployee(CTX, ['cashier'], created.employee.id, {
        name: 'Hack',
        rolesByStore: { 'store-1': 'owner' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('forbidden');
      }
      // La fiche d'origine est inchangée.
      const [stored] = await service.listEmployees(CTX);
      expect(stored?.name).toBe('Avant');
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne renvoie pas les fiches d’un autre magasin', async () => {
      await service.createEmployee(CTX, ['owner'], {
        name: 'Store1',
        rolesByStore: { 'store-1': 'cashier' },
      });
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      await service.createEmployee(otherCtx, ['owner'], {
        name: 'Store2',
        rolesByStore: { 'store-2': 'cashier' },
      });

      const store1 = await service.listEmployees(CTX);
      expect(store1).toHaveLength(1);
      expect(store1[0]?.name).toBe('Store1');
    });
  });
});
