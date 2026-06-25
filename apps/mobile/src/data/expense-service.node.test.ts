/**
 * @jest-environment node
 *
 * Tests d'intégration — module dépenses (couche Data, tâche 22.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 12.1 : persister une dépense (< 1 s) puis l'ajouter à la File_Sync, sans réseau.
 *   - 12.2/12.3/12.4 : montant entier en unités mineures + ISO 4217, rejet sinon (message FR).
 *   - 12.5/12.6 : voix/OCR → formulaire pré-rempli en cas d'échec.
 *   - 12.7 : exactement une catégorie ; défaut « Non catégorisé » créée si aucune sélection.
 *   - 12.8 : agrégation par devise pour la Marge_Nette.
 *   - 12.9 : interrogation RAG_Structure par catégorie et par devise.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (tables `expense`,
 * `expense_category`, `sync_queue`, `audit_log`). Aucun simulacre de données. Le test de propriété
 * nommé (Property 34) relève de la tâche 22.2.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type SqlRow } from './local-database';
import { runMigrations } from './migrations';
import { BaseRepository, SqliteAuditLogWriter, type TenantContext } from './repository';
import { SqliteSyncEnqueuer } from './sync-queue';
import { DEFAULT_EXPENSE_CATEGORY_ID } from '../domain/expense';
import {
  EXPENSE_CATEGORY_DEF,
  EXPENSE_DEF,
  ExpenseService,
  type StoredExpense,
  type StoredExpenseCategory,
} from './expense-service';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;

async function readSyncQueue(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM sync_queue` }));
}

describe('ExpenseService — saisie et persistance des dépenses (tâche 22.1)', () => {
  let db: InMemoryLocalDatabase;
  let service: ExpenseService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `exp-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);
    const repository = new BaseRepository<StoredExpense>(db, EXPENSE_DEF, { audit, syncEnqueuer });
    const categoryRepository = new BaseRepository<StoredExpenseCategory>(db, EXPENSE_CATEGORY_DEF, {
      audit,
    });
    service = new ExpenseService({
      repository,
      categoryRepository,
      idFactory,
      now: () => FIXED_NOW,
    });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('persistance + File_Sync (Req. 12.1)', () => {
    it('persiste une dépense valide et l’affiche dans la liste', async () => {
      const result = await service.recordExpense(CTX, { amountMinor: 250_000, currency: 'CDF' });
      expect(result.ok).toBe(true);

      const stored = await service.listExpenses(CTX);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.amountMinor).toBe(250_000);
      expect(stored[0]?.currency).toBe('CDF');
      expect(stored[0]?.source).toBe('form');
    });

    it('enfile une entrée File_Sync « expense » dans la même transaction (local-write-first)', async () => {
      const result = await service.recordExpense(CTX, { amountMinor: 1_000, currency: 'USD' });
      expect(result.ok).toBe(true);

      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('expense');
      expect(queue[0]?.['status']).toBe('pending');
      if (result.ok) {
        expect(queue[0]?.['local_id']).toBe(result.expense.id);
      }
    });
  });

  describe('validation (Req. 12.4)', () => {
    it('rejette un montant flottant en nommant « montant », sans persister ni enfiler', async () => {
      const result = await service.recordExpense(CTX, { amountMinor: 12.5, currency: 'CDF' });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('validation');
        expect(result.field).toBe('montant');
      }
      expect(await service.listExpenses(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('rejette une devise non ISO 4217 en nommant « devise », sans persister', async () => {
      const result = await service.recordExpense(CTX, { amountMinor: 100, currency: 'XX' });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.field).toBe('devise');
      }
      expect(await service.listExpenses(CTX)).toHaveLength(0);
    });
  });

  describe('catégorie (Req. 12.7)', () => {
    it('applique et persiste la catégorie « Non catégorisé » par défaut', async () => {
      const result = await service.recordExpense(CTX, { amountMinor: 500, currency: 'CDF' });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.expense.categoryId).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
      }

      const categories = await service.listCategories(CTX);
      expect(categories.some((c) => c.id === DEFAULT_EXPENSE_CATEGORY_ID)).toBe(true);
    });

    it('conserve la catégorie sélectionnée par l’utilisateur', async () => {
      const result = await service.recordExpense(CTX, {
        amountMinor: 500,
        currency: 'CDF',
        categoryId: 'transport',
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.expense.categoryId).toBe('transport');
      }
    });
  });

  describe('saisie vocale / OCR (Req. 12.5, 12.6)', () => {
    it('persiste une dépense issue d’une reconnaissance vocale valide', async () => {
      const outcome = await service.recordFromRecognition(CTX, {
        ok: true,
        source: 'voice',
        fields: { amountMinor: 3_000, currency: 'CDF', categoryId: 'transport' },
      });
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.expense.source).toBe('voice');
        expect(outcome.expense.categoryId).toBe('transport');
      }
      expect(await service.listExpenses(CTX)).toHaveLength(1);
    });

    it('bascule sur le formulaire pré-rempli quand l’OCR échoue, sans persister', async () => {
      const outcome = await service.recordFromRecognition(CTX, {
        ok: false,
        source: 'ocr',
        partial: { amountMinor: 3_000 },
      });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.reason).toBe('fallback_form');
        expect(outcome.prefill).toEqual({ amountMinor: 3_000 });
      }
      expect(await service.listExpenses(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });
  });

  describe('Marge_Nette et RAG_Structure (Req. 12.8, 12.9)', () => {
    beforeEach(async () => {
      await service.recordExpense(CTX, { amountMinor: 1_000, currency: 'CDF', categoryId: 'transport' });
      await service.recordExpense(CTX, { amountMinor: 2_500, currency: 'CDF', categoryId: 'loyer' });
      await service.recordExpense(CTX, { amountMinor: 400, currency: 'USD', categoryId: 'transport' });
    });

    it('agrège les dépenses par devise pour la Marge_Nette (Req. 12.8)', async () => {
      const totals = service.totalsByCurrency(await service.listExpenses(CTX));
      expect(totals.get('CDF')).toEqual({ amountMinor: 3_500, currency: 'CDF' });
      expect(totals.get('USD')).toEqual({ amountMinor: 400, currency: 'USD' });
    });

    it('interroge les dépenses par catégorie (RAG_Structure, Req. 12.9)', async () => {
      const transport = await service.queryExpenses(CTX, { categoryId: 'transport' });
      expect(transport).toHaveLength(2);
      expect(transport.every((e) => e.categoryId === 'transport')).toBe(true);
    });

    it('interroge les dépenses par devise (RAG_Structure, Req. 12.9)', async () => {
      const cdf = await service.queryExpenses(CTX, { currency: 'CDF' });
      expect(cdf).toHaveLength(2);
      expect(cdf.every((e) => e.currency === 'CDF')).toBe(true);
    });

    it('combine catégorie et devise dans l’interrogation', async () => {
      const usdTransport = await service.queryExpenses(CTX, {
        categoryId: 'transport',
        currency: 'USD',
      });
      expect(usdTransport).toHaveLength(1);
      expect(usdTransport[0]?.amountMinor).toBe(400);
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne renvoie pas les dépenses d’un autre magasin', async () => {
      await service.recordExpense(CTX, { amountMinor: 1_000, currency: 'CDF' });
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      await service.recordExpense(otherCtx, { amountMinor: 9_999, currency: 'CDF' });

      const store1 = await service.listExpenses(CTX);
      expect(store1).toHaveLength(1);
      expect(store1[0]?.amountMinor).toBe(1_000);
    });
  });
});
