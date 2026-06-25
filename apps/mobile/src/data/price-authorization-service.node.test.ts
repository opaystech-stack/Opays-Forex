/**
 * @jest-environment node
 *
 * Tests d'intégration — Demande_Autorisation_Reduction (couche Data, tâche 21.2).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 11.6 : création d'une demande adressée au Role_Patron sur blocage sous le Prix_Plancher.
 *   - 11.7 : demande accordée par le Role_Patron → validation au prix négocié.
 *   - 11.8 : demande refusée → blocage maintenu, prix conservé, refus indiqué.
 *   - 11.9 : une ligne en attente reste bloquée sans empêcher l'enregistrement local ni la
 *            validation des autres lignes (y compris hors ligne).
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles. Aucun simulacre de données.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type Transaction } from './local-database';
import { runMigrations } from './migrations';
import { type TenantContext } from './repository';
import { type Role } from '../domain/rbac';
import { SqliteSyncEnqueuer } from './sync-queue';
import { PRODUCT_TABLE, SaleService } from './sale-service';
import { PriceAuthorizationService } from './price-authorization-service';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;

async function seedProduct(
  tx: Transaction,
  ctx: TenantContext,
  product: {
    id: string;
    costMinor: number;
    floorMinor: number;
    initialMinor: number;
    currency: string;
    stockQty: number;
  },
): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${PRODUCT_TABLE}
            (id, tenant_id, store_id, name, cost_minor, floor_minor, initial_minor, currency, stock_qty, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      product.id,
      ctx.tenantId,
      ctx.storeId,
      `Article ${product.id}`,
      product.costMinor,
      product.floorMinor,
      product.initialMinor,
      product.currency,
      product.stockQty,
      FIXED_NOW,
      1,
    ],
  });
}

describe('PriceAuthorizationService — Demande_Autorisation_Reduction (tâche 21.2)', () => {
  let db: InMemoryLocalDatabase;
  let service: PriceAuthorizationService;
  let saleService: SaleService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    service = new PriceAuthorizationService({ db, idFactory, now: () => FIXED_NOW });
    saleService = new SaleService({
      db,
      syncEnqueuer: new SqliteSyncEnqueuer(() => FIXED_NOW),
      idFactory,
      now: () => FIXED_NOW,
    });

    await db.transaction(async (tx) => {
      await seedProduct(tx, CTX, {
        id: 'p1',
        costMinor: 1000,
        floorMinor: 1500,
        initialMinor: 2000,
        currency: 'CDF',
        stockQty: 10,
      });
      await seedProduct(tx, CTX, {
        id: 'p2',
        costMinor: 500,
        floorMinor: 800,
        initialMinor: 1200,
        currency: 'CDF',
        stockQty: 5,
      });
    });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('création de la demande (Req. 11.6)', () => {
    it('crée une demande pending pour un prix sous le Prix_Plancher', async () => {
      const result = await service.requestReduction(CTX, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1400,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.request.status).toBe('pending');
      expect(result.request.requestedPriceMinor).toBe(1400);

      const pending = await service.listRequests(CTX, 'pending');
      expect(pending).toHaveLength(1);
    });

    it('refuse la création si le prix est ≥ Prix_Plancher', async () => {
      const result = await service.requestReduction(CTX, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1600,
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('not_below_floor');
    });

    it('refuse la création pour un article d’un autre magasin (isolation)', async () => {
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      const result = await service.requestReduction(otherCtx, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1400,
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('unknown_product');
    });
  });

  describe('décision Role_Patron (Req. 11.7, 11.8)', () => {
    const patronRoles: ReadonlyArray<readonly Role[]> = [['owner'], ['super_admin']];

    it.each(patronRoles)('le Role_Patron (%s) accorde la demande (granted)', async (...roles) => {
      const created = await service.requestReduction(CTX, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1400,
      });
      if (!created.ok) throw new Error('création attendue');

      const decided = await service.decide(CTX, roles as Role[], created.request.id, true);
      expect(decided.ok).toBe(true);
      if (!decided.ok) return;
      expect(decided.request.status).toBe('granted');

      const reread = await service.findRequest(CTX, created.request.id);
      expect(reread?.status).toBe('granted');
    });

    it('un refus conserve le prix saisi et maintient le blocage (refused)', async () => {
      const created = await service.requestReduction(CTX, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1400,
      });
      if (!created.ok) throw new Error('création attendue');

      const decided = await service.decide(CTX, ['owner'], created.request.id, false);
      expect(decided.ok).toBe(true);
      if (!decided.ok) return;
      expect(decided.request.status).toBe('refused');
      expect(decided.request.requestedPriceMinor).toBe(1400);
    });

    it('un rôle non-patron ne peut pas décider (forbidden), aucun changement', async () => {
      const created = await service.requestReduction(CTX, {
        productId: 'p1',
        saleLineRef: 'line-1',
        requestedPriceMinor: 1400,
      });
      if (!created.ok) throw new Error('création attendue');

      const decided = await service.decide(CTX, ['cashier'], created.request.id, true);
      expect(decided.ok).toBe(false);
      if (decided.ok) return;
      expect(decided.reason).toBe('forbidden');

      const reread = await service.findRequest(CTX, created.request.id);
      expect(reread?.status).toBe('pending');
    });

    it('refuse de décider une demande introuvable (not_found)', async () => {
      const decided = await service.decide(CTX, ['owner'], 'inexistant', true);
      expect(decided.ok).toBe(false);
      if (decided.ok) return;
      expect(decided.reason).toBe('not_found');
    });
  });

  describe('isolation d’une ligne en attente — confirmNegotiatedSale (Req. 11.9)', () => {
    it('valide les autres lignes tandis qu’une ligne bloquée est exclue', async () => {
      const result = await saleService.confirmNegotiatedSale(CTX, {
        source: 'touch',
        lines: [
          // p1 sous le plancher, en attente → bloquée
          { productId: 'p1', qty: 1, unitPriceMinor: 1400, negotiationStatus: 'pending_authorization' },
          // p2 au Prix_Initial → validable
          { productId: 'p2', qty: 2 },
        ],
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // Seule la ligne p2 est enregistrée.
      expect(result.sale.lines).toHaveLength(1);
      expect(result.sale.lines[0]?.productId).toBe('p2');
      expect(result.blocked).toHaveLength(1);
      expect(result.blocked[0]?.productId).toBe('p1');

      // Stock : p2 décrémenté, p1 inchangé (ligne bloquée non enregistrée).
      expect(await saleService.stockQtyOf(CTX, 'p2')).toBe(3);
      expect(await saleService.stockQtyOf(CTX, 'p1')).toBe(10);
    });

    it('valide une ligne sous le plancher dont la réduction est accordée (Req. 11.7)', async () => {
      const result = await saleService.confirmNegotiatedSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 1, unitPriceMinor: 1400, negotiationStatus: 'authorized' }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.sale.lines).toHaveLength(1);
      expect(result.sale.lines[0]?.unitPriceMinor).toBe(1400);
      expect(result.sale.lines[0]?.negotiationStatus).toBe('authorized');
      expect(result.blocked).toHaveLength(0);
    });

    it('n’enregistre rien si toutes les lignes sont bloquées (all_blocked)', async () => {
      const result = await saleService.confirmNegotiatedSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 1, unitPriceMinor: 1400, negotiationStatus: 'none' }],
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('all_blocked');
      expect(result.blocked).toHaveLength(1);
      expect(await saleService.listSales(CTX)).toHaveLength(0);
      expect(await saleService.stockQtyOf(CTX, 'p1')).toBe(10);
    });
  });
});
