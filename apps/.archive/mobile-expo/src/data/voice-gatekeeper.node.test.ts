/**
 * @jest-environment node
 *
 * Tests d'intégration — Voice Gatekeeper (couche Data, tâche 24.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 14.1 / 14.2 : vente reconnue → Brouillon_Vente ; dépense reconnue → Brouillon_Depense.
 *   - 14.3 / 14.9 : récapitulatif présenté + énoncé FR par le Module_TTS.
 *   - 14.4 : brouillon non validé traité UNIQUEMENT en mémoire (aucune écriture / File_Sync).
 *   - 14.5 : validation → écriture locale + File_Sync (via les services métier).
 *   - 14.6 : annulation → purge mémoire, aucune trace.
 *   - 14.7 : intention non reconnue / champ manquant → aucun brouillon persistable, invite.
 *   - 14.8 : échec d'écriture → brouillon conservé en mémoire, aucune entrée File_Sync, signalé.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * transactions, migrations réelles (tables `sale`, `expense`, `sync_queue`, …). Aucun simulacre de
 * données. Les tests de propriété nommés (Property 37–44) relèvent des tâches 24.3–24.10.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type SqlRow, type Transaction } from './local-database';
import { runMigrations } from './migrations';
import { BaseRepository, SqliteAuditLogWriter, type TenantContext } from './repository';
import { SqliteSyncEnqueuer } from './sync-queue';
import { SaleService, PRODUCT_TABLE } from './sale-service';
import {
  ExpenseService,
  EXPENSE_CATEGORY_DEF,
  EXPENSE_DEF,
  type StoredExpense,
  type StoredExpenseCategory,
} from './expense-service';
import {
  VoiceGatekeeper,
  type DraftRecognizer,
  type DraftSource,
  type TtsProvider,
} from './voice-gatekeeper';
import type { RawRecognition } from '../domain/voice';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;

/** Recognizer programmable : renvoie une reconnaissance fixée par test (couture tâche 24.2). */
class StubRecognizer implements DraftRecognizer {
  constructor(private next: RawRecognition) {}
  setNext(next: RawRecognition): void {
    this.next = next;
  }
  recognize(_transcript: string, _source: DraftSource): RawRecognition {
    return this.next;
  }
}

/** TTS capturant les énoncés (Module_TTS simulé). */
class CapturingTts implements TtsProvider {
  readonly spoken: string[] = [];
  async speakFr(summary: string): Promise<void> {
    this.spoken.push(summary);
  }
}

async function seedProduct(tx: Transaction): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${PRODUCT_TABLE}
            (id, tenant_id, store_id, name, cost_minor, floor_minor, initial_minor, currency, stock_qty, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: ['p1', CTX.tenantId, CTX.storeId, 'Article p1', 1000, 1500, 2000, 'CDF', 10, FIXED_NOW, 1],
  });
}

async function readSyncQueue(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM sync_queue` }));
}

describe('VoiceGatekeeper — flux contrôlé voix → brouillon → validation (tâche 24.1)', () => {
  let db: InMemoryLocalDatabase;
  let saleService: SaleService;
  let expenseService: ExpenseService;
  let recognizer: StubRecognizer;
  let tts: CapturingTts;
  let gatekeeper: VoiceGatekeeper;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    await db.transaction((tx) => seedProduct(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);

    saleService = new SaleService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
    const repository = new BaseRepository<StoredExpense>(db, EXPENSE_DEF, { audit, syncEnqueuer });
    const categoryRepository = new BaseRepository<StoredExpenseCategory>(db, EXPENSE_CATEGORY_DEF, {
      audit,
    });
    expenseService = new ExpenseService({ repository, categoryRepository, idFactory, now: () => FIXED_NOW });

    recognizer = new StubRecognizer({ kind: 'unknown', fields: {}, confidence: 0 });
    tts = new CapturingTts();
    gatekeeper = new VoiceGatekeeper({ recognizer, saleService, expenseService, tts });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('brouillon en mémoire uniquement (Req. 14.1, 14.2, 14.4)', () => {
    it('produit un Brouillon_Vente sans aucune écriture ni File_Sync', async () => {
      recognizer.setNext({ kind: 'sale', fields: { productId: 'p1', qty: 2 }, confidence: 0.9 });
      const draft = gatekeeper.buildDraft('vends 2 articles p1', 'backend');

      expect(draft.kind).toBe('sale');
      expect(gatekeeper.pendingDraft()).toEqual(draft);
      // Aucune écriture (Req. 14.4).
      expect(await saleService.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('produit un Brouillon_Depense sans aucune écriture ni File_Sync', async () => {
      recognizer.setNext({ kind: 'expense', fields: { amountMinor: 5000, currency: 'CDF' }, confidence: 0.8 });
      const draft = gatekeeper.buildDraft('dépense 5000 CDF', 'local_nlu');

      expect(draft.kind).toBe('expense');
      expect(await expenseService.listExpenses(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });
  });

  describe('récapitulatif TTS (Req. 14.3, 14.9)', () => {
    it('énonce le récapitulatif français du brouillon', async () => {
      recognizer.setNext({
        kind: 'sale',
        fields: { productId: 'p1', qty: 2, unitPriceMinor: 2000, currency: 'CDF' },
        confidence: 1,
      });
      const draft = gatekeeper.buildDraft('t', 'backend');
      const spoken = await gatekeeper.speakSummary(draft);

      expect(tts.spoken).toHaveLength(1);
      expect(spoken).toContain('Vente');
      expect(spoken).toContain('4000 CDF');
    });
  });

  describe('validation → écriture locale + File_Sync (Req. 14.5)', () => {
    it('valide un Brouillon_Vente : écrit la vente, décrémente le stock, enfile File_Sync, purge mémoire', async () => {
      recognizer.setNext({ kind: 'sale', fields: { productId: 'p1', qty: 2 }, confidence: 0.9 });
      const draft = gatekeeper.buildDraft('vends 2 p1', 'backend');

      const result = await gatekeeper.commit(CTX, draft);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.kind).toBe('sale');

      const sales = await saleService.listSales(CTX);
      expect(sales).toHaveLength(1);
      expect(sales[0]?.id).toBe(result.localId);
      expect(await saleService.stockQtyOf(CTX, 'p1')).toBe(8);

      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('sale');

      // Mémoire purgée après validation (Req. 14.5).
      expect(gatekeeper.pendingDraft()).toBeNull();
    });

    it('valide un Brouillon_Depense : persiste la dépense, enfile File_Sync, purge mémoire', async () => {
      recognizer.setNext({
        kind: 'expense',
        fields: { amountMinor: 5000, currency: 'CDF', categoryId: 'Transport' },
        confidence: 0.8,
      });
      const draft = gatekeeper.buildDraft('dépense 5000 CDF transport', 'backend');

      const result = await gatekeeper.commit(CTX, draft);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.kind).toBe('expense');

      const expenses = await expenseService.listExpenses(CTX);
      expect(expenses).toHaveLength(1);
      expect(expenses[0]?.amountMinor).toBe(5000);
      expect(expenses[0]?.source).toBe('voice');

      const queue = await readSyncQueue(db);
      expect(queue.some((row) => row['kind'] === 'expense')).toBe(true);
      expect(gatekeeper.pendingDraft()).toBeNull();
    });
  });

  describe('annulation (Req. 14.6)', () => {
    it('purge le brouillon de la mémoire sans aucune écriture ni entrée File_Sync', async () => {
      recognizer.setNext({ kind: 'sale', fields: { productId: 'p1', qty: 2 }, confidence: 0.9 });
      gatekeeper.buildDraft('vends 2 p1', 'backend');

      gatekeeper.cancel();

      expect(gatekeeper.pendingDraft()).toBeNull();
      expect(await saleService.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });
  });

  describe('intention non reconnue / champ manquant (Req. 14.7)', () => {
    it('refuse de valider un brouillon inconnu, sans écriture, et conserve le brouillon + invite', async () => {
      recognizer.setNext({ kind: 'unknown', fields: {}, confidence: 0.1 });
      const draft = gatekeeper.buildDraft('???', 'backend');

      const result = await gatekeeper.commit(CTX, draft);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('not_persistable');
      expect(result.message.length).toBeGreaterThan(0);

      expect(await saleService.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
      expect(gatekeeper.pendingDraft()).toEqual(draft);
    });

    it('refuse une vente sans quantité (champ obligatoire manquant), sans écriture', async () => {
      recognizer.setNext({ kind: 'sale', fields: { productId: 'p1' }, confidence: 0.9 });
      const draft = gatekeeper.buildDraft('vends p1', 'backend');

      const result = await gatekeeper.commit(CTX, draft);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('not_persistable');
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('refuse (rejet métier) une vente d’un article inconnu, sans écriture', async () => {
      recognizer.setNext({ kind: 'sale', fields: { productId: 'inconnu', qty: 1 }, confidence: 0.9 });
      const draft = gatekeeper.buildDraft('vends 1 inconnu', 'backend');

      const result = await gatekeeper.commit(CTX, draft);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('rejected');
      expect(await saleService.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
      // Brouillon conservé pour réessai.
      expect(gatekeeper.pendingDraft()).toEqual(draft);
    });
  });

  describe('échec d’écriture (Req. 14.8)', () => {
    it('conserve le brouillon en mémoire et signale l’échec, sans entrée File_Sync', async () => {
      // Service de vente qui jette à l'écriture (simulateur d'échec de transaction locale).
      const failingSale = {
        confirmSale: async () => {
          throw new Error('échec d’écriture locale');
        },
      } as unknown as SaleService;
      const gk = new VoiceGatekeeper({
        recognizer,
        saleService: failingSale,
        expenseService,
        tts,
      });

      recognizer.setNext({ kind: 'sale', fields: { productId: 'p1', qty: 2 }, confidence: 0.9 });
      const draft = gk.buildDraft('vends 2 p1', 'backend');

      const result = await gk.commit(CTX, draft);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('write_failure');

      // Aucune entrée File_Sync, brouillon conservé en mémoire (Req. 14.8).
      expect(await readSyncQueue(db)).toHaveLength(0);
      expect(gk.pendingDraft()).toEqual(draft);
    });
  });
});

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Compte total des lignes des tables d'opérations susceptibles d'être écrites par une validation
 * (`sale`, `expense`, `stock_movement`) — preuve d'absence d'écriture dans `LocalDatabase`.
 */
async function countOperationRows(db: InMemoryLocalDatabase): Promise<number> {
  return db.transaction(async (tx) => {
    let total = 0;
    for (const table of ['sale', 'expense', 'stock_movement']) {
      const row = await tx.get<SqlRow>({ sql: `SELECT COUNT(*) AS n FROM ${table}` });
      total += Number(row?.['n'] ?? 0);
    }
    return total;
  });
}

/**
 * Reconnaissance vocale arbitraire (vente / dépense / intention inconnue), avec des champs candidats
 * éventuellement incomplets ou de type inattendu, afin de couvrir aussi bien les brouillons
 * persistables que non persistables. Aucun de ces brouillons n'est validé (pas de `commit`).
 */
const recognitionArb: fc.Arbitrary<RawRecognition> = fc
  .record({
    kind: fc.constantFrom<'sale' | 'expense' | 'unknown'>('sale', 'expense', 'unknown'),
    productId: fc.option(fc.constantFrom('p1', 'p2', 'inconnu'), { nil: undefined }),
    qty: fc.option(fc.integer({ min: -5, max: 50 }), { nil: undefined }),
    unitPriceMinor: fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: undefined }),
    amountMinor: fc.option(fc.integer({ min: -1000, max: 1_000_000 }), { nil: undefined }),
    currency: fc.option(fc.constantFrom('CDF', 'USD', 'EUR'), { nil: undefined }),
    categoryId: fc.option(fc.constantFrom('Transport', 'Loyer'), { nil: undefined }),
    confidence: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ kind, confidence, ...rest }) => {
    const fields: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) {
        fields[key] = value;
      }
    }
    return { kind, fields, confidence };
  });

describe('Property 38 — Brouillon non validé en mémoire seulement (Req. 14.4)', () => {
  let db: InMemoryLocalDatabase;
  let saleService: SaleService;
  let expenseService: ExpenseService;
  let recognizer: StubRecognizer;
  let tts: CapturingTts;
  let gatekeeper: VoiceGatekeeper;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    await db.transaction((tx) => seedProduct(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);

    saleService = new SaleService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
    const repository = new BaseRepository<StoredExpense>(db, EXPENSE_DEF, { audit, syncEnqueuer });
    const categoryRepository = new BaseRepository<StoredExpenseCategory>(db, EXPENSE_CATEGORY_DEF, {
      audit,
    });
    expenseService = new ExpenseService({
      repository,
      categoryRepository,
      idFactory,
      now: () => FIXED_NOW,
    });

    recognizer = new StubRecognizer({ kind: 'unknown', fields: {}, confidence: 0 });
    tts = new CapturingTts();
    gatekeeper = new VoiceGatekeeper({ recognizer, saleService, expenseService, tts });
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 38: Brouillon non validé en mémoire seulement : pour tout
  // brouillon non encore validé, il n'existe aucune écriture dans LocalDatabase ni aucune entrée
  // File_Sync qui lui corresponde.
  it('ne produit aucune écriture LocalDatabase ni entrée File_Sync tant que le brouillon n’est pas validé', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(recognitionArb, { minLength: 1, maxLength: 8 }), async (recos) => {
        // Construit (et reconstruit) une suite de brouillons via le gatekeeper, SANS jamais valider.
        for (const reco of recos) {
          recognizer.setNext(reco);
          const draft = gatekeeper.buildDraft(reco.kind === 'unknown' ? '???' : 'commande', 'backend');
          // Énoncer le récapitulatif (lecture seule) ne doit pas non plus écrire.
          await gatekeeper.speakSummary(draft);
          // Le brouillon courant reste tenu en mémoire (aucune sérialisation/persistance).
          expect(gatekeeper.pendingDraft()).toEqual(draft);
        }

        // Aucune opération écrite et aucune entrée File_Sync ne correspond à un brouillon non validé.
        expect(await countOperationRows(db)).toBe(0);
        expect(await readSyncQueue(db)).toHaveLength(0);
        expect(await saleService.listSales(CTX)).toHaveLength(0);
        expect(await expenseService.listExpenses(CTX)).toHaveLength(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('Property 39 — Annulation sans trace (Req. 14.6)', () => {
  let db: InMemoryLocalDatabase;
  let saleService: SaleService;
  let expenseService: ExpenseService;
  let recognizer: StubRecognizer;
  let tts: CapturingTts;
  let gatekeeper: VoiceGatekeeper;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    await db.transaction((tx) => seedProduct(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const audit = new SqliteAuditLogWriter(db, () => `audit-${++seq}`);
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);

    saleService = new SaleService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
    const repository = new BaseRepository<StoredExpense>(db, EXPENSE_DEF, { audit, syncEnqueuer });
    const categoryRepository = new BaseRepository<StoredExpenseCategory>(db, EXPENSE_CATEGORY_DEF, {
      audit,
    });
    expenseService = new ExpenseService({
      repository,
      categoryRepository,
      idFactory,
      now: () => FIXED_NOW,
    });

    recognizer = new StubRecognizer({ kind: 'unknown', fields: {}, confidence: 0 });
    tts = new CapturingTts();
    gatekeeper = new VoiceGatekeeper({ recognizer, saleService, expenseService, tts });
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 39: Annulation sans trace : pour tout brouillon annulé,
  // il ne subsiste aucune écriture locale ni entrée File_Sync.
  it('purge tout brouillon annulé (pendingDraft() === null) sans laisser d’écriture locale ni d’entrée File_Sync', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(recognitionArb, { minLength: 1, maxLength: 8 }), async (recos) => {
        // Construit une suite de brouillons (vente / dépense / inconnu) puis ANNULE chacun d'eux.
        for (const reco of recos) {
          recognizer.setNext(reco);
          const draft = gatekeeper.buildDraft(
            reco.kind === 'unknown' ? '???' : 'commande',
            'backend',
          );
          // Énoncer le récapitulatif (lecture seule) ne doit produire aucune trace persistante.
          await gatekeeper.speakSummary(draft);

          // Annulation : purge mémoire, AUCUNE écriture locale ni entrée File_Sync (Req. 14.6).
          gatekeeper.cancel();

          // Après annulation, plus aucun brouillon n'est tenu en mémoire.
          expect(gatekeeper.pendingDraft()).toBeNull();
        }

        // Annulation idempotente : un cancel supplémentaire reste sans effet ni trace.
        gatekeeper.cancel();
        expect(gatekeeper.pendingDraft()).toBeNull();

        // Aucune opération écrite et aucune entrée File_Sync ne subsiste après les annulations.
        expect(await countOperationRows(db)).toBe(0);
        expect(await readSyncQueue(db)).toHaveLength(0);
        expect(await saleService.listSales(CTX)).toHaveLength(0);
        expect(await expenseService.listExpenses(CTX)).toHaveLength(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
