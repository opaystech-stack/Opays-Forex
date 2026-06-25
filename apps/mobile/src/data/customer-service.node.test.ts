/**
 * @jest-environment node
 *
 * Tests d'intégration — gestion des fiches clients (couche Data, tâche 15.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 21.1 : persister un client (nom non vide ≤ 100 caractères) et l'afficher dans la liste.
 *   - 21.2 : rejeter un nom vide/trop long, conserver les données, nommer le champ (FR).
 *   - 21.3 : solde de crédit dû en unités mineures entières + ISO 4217.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (table `customer`, `sync_queue`,
 * `audit_log`). Aucun simulacre de données. Le test de propriété nommé (Property 56) relève de la
 * tâche 15.2.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { runMigrations } from './migrations';
import { BaseRepository, SqliteAuditLogWriter, type TenantContext } from './repository';
import type { SqlRow } from './local-database';
import { SqliteSyncEnqueuer } from './sync-queue';
import {
  CUSTOMER_DEF,
  CUSTOMER_NOT_FOUND_MESSAGE,
  CustomerService,
  type StoredCustomer,
} from './customer-service';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

/** Lit la File_Sync pour vérifier l'enfilage transactionnel des fiches clients. */
async function readSyncQueue(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM sync_queue` }));
}

describe('CustomerService — gestion des fiches clients (tâche 15.1)', () => {
  let db: InMemoryLocalDatabase;
  let service: CustomerService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `cust-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => 1_700_000_000_000);
    const repository = new BaseRepository<StoredCustomer>(db, CUSTOMER_DEF, {
      audit,
      syncEnqueuer,
    });
    service = new CustomerService({ repository, idFactory });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('création et persistance (Req. 21.1)', () => {
    it('persiste une fiche de nom valide et l’affiche dans la liste', async () => {
      const result = await service.createCustomer(CTX, { name: 'Mama Ngalula' });
      expect(result.ok).toBe(true);

      const stored = await service.listCustomers(CTX);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.name).toBe('Mama Ngalula');
    });

    it('normalise le nom (trim) avant persistance', async () => {
      const result = await service.createCustomer(CTX, { name: '  Kabasele  ' });
      expect(result.ok).toBe(true);
      const [stored] = await service.listCustomers(CTX);
      expect(stored?.name).toBe('Kabasele');
    });

    it('enfile une entrée File_Sync « customer » dans la même transaction (local-write-first)', async () => {
      const result = await service.createCustomer(CTX, { name: 'Client Sync' });
      expect(result.ok).toBe(true);

      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('customer');
      expect(queue[0]?.['status']).toBe('pending');
      if (result.ok) {
        expect(queue[0]?.['local_id']).toBe(result.customer.id);
      }
    });
  });

  describe('validation (Req. 21.2)', () => {
    it('rejette un nom vide en nommant le champ, sans persister ni enfiler', async () => {
      const result = await service.createCustomer(CTX, { name: '   ' });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('nom');
      }
      expect(await service.listCustomers(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('rejette un nom de plus de 100 caractères, sans persister', async () => {
      const result = await service.createCustomer(CTX, { name: 'a'.repeat(101) });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('nom');
      }
      expect(await service.listCustomers(CTX)).toHaveLength(0);
    });
  });

  describe('modification (Req. 21.1, 21.2)', () => {
    it('modifie le nom d’une fiche existante', async () => {
      const created = await service.createCustomer(CTX, { name: 'Avant' });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const updated = await service.updateCustomer(CTX, created.customer.id, { name: 'Après' });
      expect(updated.ok).toBe(true);

      const [stored] = await service.listCustomers(CTX);
      expect(stored?.id).toBe(created.customer.id);
      expect(stored?.name).toBe('Après');
    });

    it('refuse la modification d’une fiche introuvable', async () => {
      const result = await service.updateCustomer(CTX, 'inconnu', { name: 'X' });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('not_found');
        expect(result.message).toBe(CUSTOMER_NOT_FOUND_MESSAGE);
      }
    });

    it('rejette une modification au nom invalide sans altérer la fiche', async () => {
      const created = await service.createCustomer(CTX, { name: 'Original' });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const result = await service.updateCustomer(CTX, created.customer.id, { name: '' });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('nom');
      }
      const [stored] = await service.listCustomers(CTX);
      expect(stored?.name).toBe('Original');
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne renvoie pas les fiches d’un autre magasin', async () => {
      await service.createCustomer(CTX, { name: 'Store1' });
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      await service.createCustomer(otherCtx, { name: 'Store2' });

      const store1 = await service.listCustomers(CTX);
      expect(store1).toHaveLength(1);
      expect(store1[0]?.name).toBe('Store1');
    });
  });

  describe('solde de crédit dû (Req. 21.3)', () => {
    it('calcule le solde dû en unités mineures + ISO 4217 à partir des crédits', () => {
      const balance = service.balanceDue([
        { kind: 'credit', amountMinor: 200_000, currency: 'CDF' },
        { kind: 'repayment', amountMinor: 50_000, currency: 'CDF' },
      ]);
      expect(balance).toEqual({ amountMinor: 150_000, currency: 'CDF' });
    });

    it('renvoie null quand le client n’a aucun crédit', () => {
      expect(service.balanceDue([])).toBeNull();
    });
  });
});
