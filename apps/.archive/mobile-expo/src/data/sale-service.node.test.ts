/**
 * @jest-environment node
 *
 * Tests d'intégration — création et confirmation de vente (couche Data, tâche 13.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 10.1 : création d'une vente par saisie tactile.
 *   - 10.2 : création d'une vente par saisie vocale (couture `SaleDraft.source`).
 *   - 10.3 : à la confirmation, enregistrer en local (< 2 s) puis ajouter à la File_Sync.
 *   - 10.4 / 10.5 : montants en unités mineures entières + ISO 4217 (jamais de flottant).
 *   - 10.6 : décrément du stock local de l'article vendu pour le magasin actif.
 *   - 10.7 : parcours hors réseau (le service n'effectue aucune I/O réseau).
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (tables `product`, `sale`,
 * `stock_movement`, `sync_queue`). Aucun simulacre de données. Les tests de propriété nommés
 * (Property 26 / Property 27) relèvent des tâches 13.3 / 13.4 et ne sont pas implémentés ici.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type SqlRow, type Transaction } from './local-database';
import { runMigrations } from './migrations';
import { type TenantContext } from './repository';
import { SqliteSyncEnqueuer } from './sync-queue';
import {
  PRODUCT_TABLE,
  SALE_LOCAL_PERSIST_BUDGET_MS,
  SaleService,
  STOCK_MOVEMENT_TABLE,
  type StockAlert,
  type StockAlertSink,
} from './sale-service';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;

/** Insère un article (toutes valeurs liées en paramètres). */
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

async function readSyncQueue(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) => tx.all<SqlRow>({ sql: `SELECT * FROM sync_queue` }));
}

async function readStockMovements(db: InMemoryLocalDatabase): Promise<SqlRow[]> {
  return db.transaction((tx) =>
    tx.all<SqlRow>({ sql: `SELECT * FROM ${STOCK_MOVEMENT_TABLE} ORDER BY id ASC` }),
  );
}

describe('SaleService — création et confirmation de vente (tâche 13.1)', () => {
  let db: InMemoryLocalDatabase;
  let service: SaleService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);
    service = new SaleService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });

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

  describe('création tactile (Req. 10.1, 10.3, 10.6)', () => {
    it('confirme une vente tactile, persiste, décrémente le stock et enfile File_Sync', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 3 }],
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      // Persistée en local (Req. 10.3) et dans le budget (< 2 s).
      expect(result.elapsedMs).toBeLessThanOrEqual(SALE_LOCAL_PERSIST_BUDGET_MS);
      const stored = await service.listSales(CTX);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.id).toBe(result.sale.id);

      // Prix unitaire par défaut = Prix_Initial (2000) ; total = 3 × 2000.
      expect(result.sale.lines[0]?.unitPriceMinor).toBe(2000);
      expect(result.sale.totalMinor).toBe(6000);
      expect(result.sale.currency).toBe('CDF');

      // Stock décrémenté de exactement 3 (Req. 10.6).
      expect(await service.stockQtyOf(CTX, 'p1')).toBe(7);

      // Entrée File_Sync « sale » enfilée (Req. 10.3).
      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('sale');
      expect(queue[0]?.['status']).toBe('pending');
      expect(queue[0]?.['local_id']).toBe(result.sale.id);

      // Un mouvement de stock par ligne, delta négatif.
      const movements = await readStockMovements(db);
      expect(movements).toHaveLength(1);
      expect(movements[0]?.['delta']).toBe(-3);
      expect(movements[0]?.['product_id']).toBe('p1');
    });

    it('gère une vente multi-lignes (montants entiers, total exact)', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'touch',
        lines: [
          { productId: 'p1', qty: 2 },
          { productId: 'p2', qty: 4 },
        ],
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      // total = 2 × 2000 + 4 × 1200.
      expect(result.sale.totalMinor).toBe(8800);
      expect(await service.stockQtyOf(CTX, 'p1')).toBe(8);
      expect(await service.stockQtyOf(CTX, 'p2')).toBe(1);
      expect(await readStockMovements(db)).toHaveLength(2);
    });

    it('applique un prix négocié fourni (≥ Prix_Plancher)', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 1, unitPriceMinor: 1800 }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.sale.lines[0]?.unitPriceMinor).toBe(1800);
      expect(result.sale.totalMinor).toBe(1800);
    });
  });

  describe('création vocale (Req. 10.2)', () => {
    it('confirme une vente issue de la voix via la couture source', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'voice',
        lines: [{ productId: 'p2', qty: 1 }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.sale.lines[0]?.unitPriceMinor).toBe(1200);
      expect(await service.stockQtyOf(CTX, 'p2')).toBe(4);
    });
  });

  describe('rejet sans écriture (Req. 10.8, atomicité)', () => {
    it('rejette une vente vide sans rien écrire', async () => {
      const result = await service.confirmSale(CTX, { source: 'voice', lines: [] });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toBe('empty_sale');

      expect(await service.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
      expect(await readStockMovements(db)).toHaveLength(0);
      // Stock inchangé.
      expect(await service.stockQtyOf(CTX, 'p1')).toBe(10);
    });

    it('rejette un article inconnu (isolation : autre magasin) sans modifier le stock', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'inconnu', qty: 1 }],
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toBe('unknown_product');
      expect(result.productId).toBe('inconnu');
      expect(await service.listSales(CTX)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    });

    it('rejette une quantité invalide', async () => {
      const result = await service.confirmSale(CTX, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 0 }],
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toBe('invalid_qty');
      expect(await service.stockQtyOf(CTX, 'p1')).toBe(10);
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne voit pas les articles d’un autre magasin (vente rejetée)', async () => {
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      // p1 existe dans store-1 mais pas dans store-2.
      const result = await service.confirmSale(otherCtx, {
        source: 'touch',
        lines: [{ productId: 'p1', qty: 1 }],
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toBe('unknown_product');
      // Le stock de store-1 reste intact.
      expect(await service.stockQtyOf(CTX, 'p1')).toBe(10);
    });

    it('ne renvoie pas les ventes d’un autre magasin', async () => {
      await service.confirmSale(CTX, { source: 'touch', lines: [{ productId: 'p1', qty: 1 }] });
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      expect(await service.listSales(otherCtx)).toHaveLength(0);
      expect(await service.listSales(CTX)).toHaveLength(1);
    });
  });
});

describe('SaleService — stock insuffisant + alerte au responsable (tâche 13.2, Req. 10.9)', () => {
  let db: InMemoryLocalDatabase;
  let alerts: StockAlert[];
  let stockAlertSink: StockAlertSink;
  let service: SaleService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);
    alerts = [];
    stockAlertSink = { alertInsufficientStock: (a) => void alerts.push(a) };
    service = new SaleService({
      db,
      syncEnqueuer,
      stockAlertSink,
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
        stockQty: 2,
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

  it('enregistre néanmoins la vente quand le stock est insuffisant et émet une alerte', async () => {
    // p1 : stock 2, on vend 5 → manque de 3.
    const result = await service.confirmSale(CTX, {
      source: 'touch',
      lines: [{ productId: 'p1', qty: 5 }],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // La vente est enregistrée (Req. 10.9).
    expect(await service.listSales(CTX)).toHaveLength(1);
    // File_Sync et mouvement de stock écrits comme pour toute vente.
    expect(await readSyncQueue(db)).toHaveLength(1);
    expect(await readStockMovements(db)).toHaveLength(1);
    // Le stock local passe en découvert (2 - 5 = -3).
    expect(await service.stockQtyOf(CTX, 'p1')).toBe(-3);

    // Une alerte de stock est émise au responsable.
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.type).toBe('insufficient_stock');
    expect(alerts[0]?.saleId).toBe(result.sale.id);
    expect(alerts[0]?.tenantId).toBe(CTX.tenantId);
    expect(alerts[0]?.storeId).toBe(CTX.storeId);
    expect(alerts[0]?.shortfalls).toEqual([
      { productId: 'p1', requestedQty: 5, availableQty: 2, shortfallQty: 3 },
    ]);
  });

  it('n’émet aucune alerte quand le stock est suffisant', async () => {
    const result = await service.confirmSale(CTX, {
      source: 'touch',
      lines: [{ productId: 'p2', qty: 5 }],
    });
    expect(result.ok).toBe(true);
    expect(await service.stockQtyOf(CTX, 'p2')).toBe(0);
    expect(alerts).toHaveLength(0);
  });

  it('n’émet l’alerte que pour les lignes en manque (vente multi-lignes)', async () => {
    // p1 : 2 en stock, on vend 3 → manque 1 ; p2 : 5 en stock, on vend 4 → suffisant.
    const result = await service.confirmSale(CTX, {
      source: 'touch',
      lines: [
        { productId: 'p1', qty: 3 },
        { productId: 'p2', qty: 4 },
      ],
    });
    expect(result.ok).toBe(true);

    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.shortfalls).toEqual([
      { productId: 'p1', requestedQty: 3, availableQty: 2, shortfallQty: 1 },
    ]);
  });

  it('enregistre la vente même si le récepteur d’alerte lève (alerte non bloquante)', async () => {
    const throwingService = new SaleService({
      db,
      syncEnqueuer: new SqliteSyncEnqueuer(() => FIXED_NOW),
      stockAlertSink: {
        alertInsufficientStock: () => {
          throw new Error('notification indisponible');
        },
      },
      idFactory: (): string => `id-throw-${++seq}`,
      now: () => FIXED_NOW,
    });

    const result = await throwingService.confirmSale(CTX, {
      source: 'touch',
      lines: [{ productId: 'p1', qty: 5 }],
    });

    expect(result.ok).toBe(true);
    expect(await service.listSales(CTX)).toHaveLength(1);
    expect(await service.stockQtyOf(CTX, 'p1')).toBe(-3);
  });
});
