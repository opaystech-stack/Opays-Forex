/**
 * @jest-environment node
 *
 * Tests d'intégration — crédits et remboursements clients (couche Data, tâche 15.3).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 21.4 : persister un crédit/remboursement valide (montant entier 1..999 999 999 999 + ISO 4217)
 *            et l'ajouter à la File_Sync.
 *   - 21.5 : rejeter si montant hors bornes, devise non ISO 4217, ou remboursement > solde dû, sans
 *            modifier ni le solde ni la File_Sync, message FR nommant la cause.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (table `credit`, `sync_queue`,
 * `audit_log`). Aucun simulacre de données. Le test de propriété nommé (Property 57) relève de la
 * tâche 15.4.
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
  CREDIT_DEF,
  CreditService,
  type StoredCredit,
} from './credit-service';
import {
  INVALID_CREDIT_AMOUNT_MESSAGE,
  INVALID_CREDIT_CURRENCY_MESSAGE,
  REPAYMENT_EXCEEDS_BALANCE_MESSAGE,
} from '../domain/credit';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const CUSTOMER = 'cust-1';

/** Lit la File_Sync pour vérifier l'enfilage transactionnel des crédits. */
async function readSyncQueue(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM sync_queue` }));
}

describe('CreditService — crédits et remboursements (tâche 15.3)', () => {
  let db: InMemoryLocalDatabase;
  let service: CreditService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `credit-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => 1_700_000_000_000);
    const repository = new BaseRepository<StoredCredit>(db, CREDIT_DEF, { audit, syncEnqueuer });
    service = new CreditService({ repository, idFactory, now: () => 1_700_000_000_000 });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('persistance d’un crédit/remboursement valide (Req. 21.4)', () => {
    it('persiste un crédit valide et l’enfile dans la File_Sync (kind « credit »)', async () => {
      const result = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'credit',
        amountMinor: 200_000,
        currency: 'CDF',
      });
      expect(result.ok).toBe(true);

      const stored = await service.listCredits(CTX);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.kind).toBe('credit');
      expect(stored[0]?.amountMinor).toBe(200_000);

      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('credit');
      expect(queue[0]?.['status']).toBe('pending');
      if (result.ok) {
        expect(queue[0]?.['local_id']).toBe(result.credit.id);
      }
    });

    it('accepte un remboursement inférieur ou égal au solde dû et met à jour le solde', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 200_000, currency: 'CDF' });

      const repay = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'repayment',
        amountMinor: 50_000,
        currency: 'CDF',
      });
      expect(repay.ok).toBe(true);

      const balance = await service.balanceDueForCustomer(CTX, CUSTOMER, 'CDF');
      expect(balance).toEqual({ amountMinor: 150_000, currency: 'CDF' });
    });

    it('accepte un remboursement exactement égal au solde dû (borne)', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 100_000, currency: 'CDF' });
      const repay = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'repayment',
        amountMinor: 100_000,
        currency: 'CDF',
      });
      expect(repay.ok).toBe(true);
      const balance = await service.balanceDueForCustomer(CTX, CUSTOMER, 'CDF');
      expect(balance).toEqual({ amountMinor: 0, currency: 'CDF' });
    });
  });

  describe('rejet sans modifier solde ni File_Sync (Req. 21.5)', () => {
    it('rejette un montant hors bornes (flottant) en nommant « montant »', async () => {
      const result = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'credit',
        amountMinor: 12.5,
        currency: 'CDF',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.field).toBe('montant');
        expect(result.message).toBe(INVALID_CREDIT_AMOUNT_MESSAGE);
      }
      expect(await service.listCredits(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('rejette une devise non conforme ISO 4217 en nommant « devise »', async () => {
      const result = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'credit',
        amountMinor: 1_000,
        currency: 'XXX',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.field).toBe('devise');
        expect(result.message).toBe(INVALID_CREDIT_CURRENCY_MESSAGE);
      }
      expect(await service.listCredits(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('rejette un remboursement supérieur au solde dû, sans toucher au solde ni à la File_Sync', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 100_000, currency: 'CDF' });
      const queueBefore = await readSyncQueue(db);

      const result = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'repayment',
        amountMinor: 150_000,
        currency: 'CDF',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.field).toBe('remboursement');
        expect(result.message).toBe(REPAYMENT_EXCEEDS_BALANCE_MESSAGE);
      }

      // Solde inchangé (toujours 100 000), File_Sync inchangée (toujours 1 entrée : le crédit).
      const balance = await service.balanceDueForCustomer(CTX, CUSTOMER, 'CDF');
      expect(balance).toEqual({ amountMinor: 100_000, currency: 'CDF' });
      expect(await readSyncQueue(db)).toHaveLength(queueBefore.length);
    });

    it('rejette un remboursement quand le client n’a aucun crédit dans la devise', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 100_000, currency: 'CDF' });
      const result = await service.recordCredit(CTX, {
        customerId: CUSTOMER,
        kind: 'repayment',
        amountMinor: 1,
        currency: 'USD',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.field).toBe('remboursement');
      }
    });
  });

  describe('solde dû par devise (Req. 21.3)', () => {
    it('isole le solde dû par devise (pas d’addition inter-devises)', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 100_000, currency: 'CDF' });
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 50, currency: 'USD' });

      expect(await service.balanceDueForCustomer(CTX, CUSTOMER, 'CDF')).toEqual({ amountMinor: 100_000, currency: 'CDF' });
      expect(await service.balanceDueForCustomer(CTX, CUSTOMER, 'USD')).toEqual({ amountMinor: 50, currency: 'USD' });
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne renvoie pas les crédits d’un autre magasin', async () => {
      await service.recordCredit(CTX, { customerId: CUSTOMER, kind: 'credit', amountMinor: 100_000, currency: 'CDF' });
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      await service.recordCredit(otherCtx, { customerId: CUSTOMER, kind: 'credit', amountMinor: 999, currency: 'CDF' });

      const store1 = await service.listCredits(CTX);
      expect(store1).toHaveLength(1);
      expect(store1[0]?.amountMinor).toBe(100_000);
    });
  });
});
