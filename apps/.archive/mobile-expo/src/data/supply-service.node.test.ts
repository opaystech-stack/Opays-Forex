/**
 * @jest-environment node
 *
 * Tests d'intégration — saisie d'approvisionnement de stock (couche Data, tâche 23.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 13.1 / 13.2 / 13.3 : origine mutuellement exclusive (Pays_Import XOR Fournisseur).
 *   - 13.4 : quantité entier 1..999 999 ; coût unitaire entier en unités mineures 1..99 999 999 999.
 *   - 13.5 : à l'enregistrement, écrire en local (< 1 s), incrémenter le stock du magasin actif,
 *            puis ajouter à la File_Sync (sans réseau).
 *   - 13.6 : rejet (origine absente/double, bornes dépassées) sans modif de stock ni File_Sync.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (tables `product`, `supply`,
 * `stock_movement`, `sync_queue`). Aucun simulacre de données. Les tests de propriété nommés
 * (Property 35 / Property 36) relèvent des tâches 23.2 / 23.3 et ne sont pas implémentés ici.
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
import { PRODUCT_TABLE } from './sale-service';
import {
  SUPPLY_LOCAL_PERSIST_BUDGET_MS,
  SUPPLY_STOCK_MOVEMENT_REASON,
  SupplyService,
} from './supply-service';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;

/** Insère un article avec un stock initial (toutes valeurs liées en paramètres). */
async function seedProduct(
  tx: Transaction,
  ctx: TenantContext,
  product: { id: string; stockQty: number },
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
      1000,
      1500,
      2000,
      'CDF',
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
    tx.all<SqlRow>({ sql: `SELECT * FROM stock_movement ORDER BY id ASC` }),
  );
}

describe('SupplyService — saisie d’approvisionnement (tâche 23.1)', () => {
  let db: InMemoryLocalDatabase;
  let service: SupplyService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));
    await db.transaction((tx) => seedProduct(tx, CTX, { id: 'prod-1', stockQty: 10 }));

    seq = 0;
    const idFactory = (): string => `sup-${++seq}`;
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);
    service = new SupplyService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
  });

  afterEach(async () => {
    await db.close();
  });

  describe('enregistrement valide (Req. 13.5)', () => {
    it('enregistre un approvisionnement importé et incrémente le stock du magasin actif', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 25,
        unitCostMinor: 1200,
        currency: 'CDF',
        importCountry: 'Chine',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.supply.origin).toEqual({ type: 'import', importCountry: 'Chine' });
      expect(result.elapsedMs).toBeLessThanOrEqual(SUPPLY_LOCAL_PERSIST_BUDGET_MS);
      // Stock incrémenté de exactement la quantité (10 + 25).
      expect(await service.stockQtyOf(CTX, 'prod-1')).toBe(35);
    });

    it('enregistre un achat local (Fournisseur) sans Pays_Import', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 5,
        unitCostMinor: 800,
        currency: 'CDF',
        supplier: 'Grossiste Kinshasa',
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.supply.origin).toEqual({ type: 'local', supplier: 'Grossiste Kinshasa' });
      expect(await service.stockQtyOf(CTX, 'prod-1')).toBe(15);
    });

    it('écrit un mouvement de stock à delta POSITIF et enfile une entrée File_Sync « supply »', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 40,
        unitCostMinor: 500,
        currency: 'CDF',
        importCountry: 'Inde',
      });
      expect(result.ok).toBe(true);

      const movements = await readStockMovements(db);
      expect(movements).toHaveLength(1);
      expect(Number(movements[0]?.['delta'])).toBe(40);
      expect(movements[0]?.['reason']).toBe(SUPPLY_STOCK_MOVEMENT_REASON);

      const queue = await readSyncQueue(db);
      expect(queue).toHaveLength(1);
      expect(queue[0]?.['kind']).toBe('supply');
      expect(queue[0]?.['status']).toBe('pending');
      if (result.ok) {
        expect(queue[0]?.['local_id']).toBe(result.supply.id);
      }
    });

    it('persiste l’approvisionnement et le rend lisible (round-trip de l’origine)', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 3,
        unitCostMinor: 99_999_999_999,
        currency: 'USD',
        supplier: 'Dépôt local',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const stored = await service.findSupply(CTX, result.supply.id);
      expect(stored).not.toBeNull();
      expect(stored?.unitCostMinor).toBe(99_999_999_999);
      expect(stored?.currency).toBe('USD');
      expect(stored?.origin).toEqual({ type: 'local', supplier: 'Dépôt local' });

      const supplies = await service.listSupplies(CTX);
      expect(supplies).toHaveLength(1);
    });
  });

  describe('rejet sans effet (Req. 13.6)', () => {
    /** Vérifie qu'aucune écriture n'a eu lieu : stock inchangé, ni supply, ni mouvement, ni sync. */
    async function expectNoSideEffect(): Promise<void> {
      expect(await service.stockQtyOf(CTX, 'prod-1')).toBe(10);
      expect(await service.listSupplies(CTX)).toHaveLength(0);
      expect(await readStockMovements(db)).toHaveLength(0);
      expect(await readSyncQueue(db)).toHaveLength(0);
    }

    it('rejette une origine absente (ni Pays_Import ni Fournisseur)', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 5,
        unitCostMinor: 800,
        currency: 'CDF',
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('origine');
      }
      await expectNoSideEffect();
    });

    it('rejette une origine ambiguë (les deux champs renseignés)', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 5,
        unitCostMinor: 800,
        currency: 'CDF',
        importCountry: 'Chine',
        supplier: 'Grossiste',
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('origine');
      }
      await expectNoSideEffect();
    });

    it('rejette une quantité hors bornes (1 000 000)', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 1_000_000,
        unitCostMinor: 800,
        currency: 'CDF',
        importCountry: 'Chine',
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('quantité');
      }
      await expectNoSideEffect();
    });

    it('rejette une quantité non entière', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 2.5,
        unitCostMinor: 800,
        currency: 'CDF',
        importCountry: 'Chine',
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('quantité');
      }
      await expectNoSideEffect();
    });

    it('rejette un coût unitaire hors bornes (> 99 999 999 999)', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'prod-1',
        qty: 5,
        unitCostMinor: 100_000_000_000,
        currency: 'CDF',
        supplier: 'Grossiste',
      });
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'validation') {
        expect(result.field).toBe('coût unitaire');
      }
      await expectNoSideEffect();
    });

    it('rejette un approvisionnement pour un article inconnu du magasin actif', async () => {
      const result = await service.recordSupply(CTX, {
        productId: 'inconnu',
        qty: 5,
        unitCostMinor: 800,
        currency: 'CDF',
        importCountry: 'Chine',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('unknown_product');
      }
      await expectNoSideEffect();
    });
  });

  describe('isolation multi-tenant (Req. 7.1)', () => {
    it('ne réapprovisionne pas un article d’un autre magasin', async () => {
      const otherCtx: TenantContext = { tenantId: 'boss-1', storeId: 'store-2' };
      // L'article prod-1 n'existe que dans store-1 ; depuis store-2 il est inconnu.
      const result = await service.recordSupply(otherCtx, {
        productId: 'prod-1',
        qty: 5,
        unitCostMinor: 800,
        currency: 'CDF',
        importCountry: 'Chine',
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe('unknown_product');
      }
      // Le stock du magasin d'origine reste inchangé.
      expect(await service.stockQtyOf(CTX, 'prod-1')).toBe(10);
    });
  });
});
