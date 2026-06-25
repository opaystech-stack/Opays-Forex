/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 13.3.
 *
 * Feature: mobile-expo-rewrite, Property 26: Variation de stock par opération — Pour toute vente
 * de quantité q d'un article, le stock local de cet article pour le magasin actif diminue
 * d'exactement q ; pour tout approvisionnement valide de quantité q, le stock augmente
 * d'exactement q (variation signée exacte, atomique avec l'entrée File_Sync).
 *
 * **Validates: Requirements 10.6, 13.5**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, migrations réelles (tables `product`, `sale`,
 * `supply`, `stock_movement`, `sync_queue`). Aucun simulacre de données.
 *
 * Pour chaque itération, un article frais est ensemencé (stock initial arbitraire, éventuellement
 * inférieur à la quantité vendue afin de couvrir aussi le découvert toléré — Req. 10.9). On
 * mesure le `stock_qty` AVANT puis APRÈS l'opération (vente ou approvisionnement) et on vérifie :
 *   1. la **variation signée exacte** : `stockAprès − stockAvant === −q` (vente) ou `+q`
 *      (approvisionnement), quel que soit le stock disponible (Req. 10.6, 13.5) ;
 *   2. l'**atomicité avec la File_Sync** : exactement une entrée File_Sync du bon type (`sale` /
 *      `supply`) portant le `local_id` de l'opération est présente — la variation de stock et
 *      l'entrée File_Sync sont écrites ensemble, dans une même transaction.
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH, type SqlRow, type Transaction } from './local-database';
import { runMigrations } from './migrations';
import { type TenantContext } from './repository';
import { SqliteSyncEnqueuer } from './sync-queue';
import { PRODUCT_TABLE, SaleService } from './sale-service';
import { SupplyService } from './supply-service';

const NUM_RUNS = 200; // ≥ 100 itérations (steering tests PBT).

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Contexte d'isolation actif (l'isolation cross-tenant est couverte par d'autres propriétés). */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };
const FIXED_NOW = 1_700_000_000_000;
const CURRENCY = 'CDF';

/**
 * Bornes choisies pour garantir des opérations TOUJOURS valides (la propriété porte sur la
 * variation de stock, pas sur la validation, couverte ailleurs) :
 *  - `qty` ≤ 10 000 et `priceMinor` ≤ 1 000 000 ⇒ total de vente ≤ 10^10 < 999 999 999 999
 *    (montant valide — pas de rejet `invalid_total`) ;
 *  - `qty` ≤ 10 000 reste dans 1..999 999 (borne de quantité d'approvisionnement — Req. 13.4) ;
 *  - `unitCostMinor` ≤ 1 000 000 reste dans 1..99 999 999 999 (Req. 13.4).
 */
const MAX_QTY = 10_000;
const MAX_PRICE_MINOR = 1_000_000;

/** Insère un article frais dans le magasin actif (toutes valeurs liées en paramètres — Req. 3.7). */
async function seedProduct(
  tx: Transaction,
  id: string,
  priceMinor: number,
  stockQty: number,
): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${PRODUCT_TABLE}
            (id, tenant_id, store_id, name, cost_minor, floor_minor, initial_minor, currency, stock_qty, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      id,
      CTX.tenantId,
      CTX.storeId,
      `Article ${id}`,
      1, // cost_minor ≤ floor_minor ≤ initial_minor (invariant du triplet de prix).
      1, // floor_minor.
      priceMinor, // initial_minor (= prix de vente par défaut).
      CURRENCY,
      stockQty,
      FIXED_NOW,
      1,
    ],
  });
}

/** Lit le `stock_qty` courant d'un article dans le magasin actif (filtré double contexte). */
async function readStockQty(db: InMemoryLocalDatabase, productId: string): Promise<number> {
  const row = await db.transaction((tx) =>
    tx.get<SqlRow>({
      sql: `SELECT stock_qty FROM ${PRODUCT_TABLE}
            WHERE id = ? AND tenant_id = ? AND store_id = ?`,
      params: [productId, CTX.tenantId, CTX.storeId],
    }),
  );
  if (row === null) throw new Error(`Article introuvable: ${productId}`);
  return Number(row['stock_qty']);
}

/** Compte les entrées File_Sync d'un type donné portant ce `local_id` (preuve d'atomicité). */
async function countSyncEntries(
  db: InMemoryLocalDatabase,
  localId: string,
  kind: 'sale' | 'supply',
): Promise<number> {
  const rows = await db.transaction((tx) =>
    tx.all<SqlRow>({
      sql: `SELECT local_id FROM sync_queue WHERE local_id = ? AND kind = ?`,
      params: [localId, kind],
    }),
  );
  return rows.length;
}

describe('Property 26 — Variation de stock par opération (tâche 13.3)', () => {
  let db: InMemoryLocalDatabase;
  let saleService: SaleService;
  let supplyService: SupplyService;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    await db.transaction((tx) => runMigrations(tx));

    seq = 0;
    const idFactory = (): string => `id-${++seq}`;
    const syncEnqueuer = new SqliteSyncEnqueuer(() => FIXED_NOW);
    saleService = new SaleService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
    supplyService = new SupplyService({ db, syncEnqueuer, idFactory, now: () => FIXED_NOW });
  });

  afterEach(async () => {
    await db.close();
  });

  it('vente ⇒ stock − q ; approvisionnement valide ⇒ stock + q (atomique avec File_Sync)', async () => {
    let counter = 0;

    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<'sale' | 'supply'>('sale', 'supply'),
        fc.integer({ min: 1, max: MAX_QTY }), // quantité q de l'opération.
        fc.integer({ min: 1, max: MAX_PRICE_MINOR }), // Prix_Initial (= prix de vente par défaut).
        fc.integer({ min: 0, max: 100_000 }), // stock initial (peut être < q : découvert toléré).
        fc.integer({ min: 1, max: MAX_PRICE_MINOR }), // coût unitaire d'approvisionnement.
        fc.boolean(), // origine d'approvisionnement : import (true) ou local (false).
        async (opKind, qty, priceMinor, initialStock, unitCostMinor, isImport) => {
          // Article frais propre à l'itération (mesure d'une variation isolée).
          const productId = `prod-${counter++}`;
          await db.transaction((tx) => seedProduct(tx, productId, priceMinor, initialStock));

          const stockBefore = await readStockQty(db, productId);

          if (opKind === 'sale') {
            const result = await saleService.confirmSale(CTX, {
              source: 'touch',
              lines: [{ productId, qty }],
            });
            expect(result.ok).toBe(true);
            if (!result.ok) return;

            // 1) Variation signée exacte : le stock diminue d'EXACTEMENT q (Req. 10.6),
            //    même si le stock disponible était insuffisant (découvert toléré — Req. 10.9).
            const stockAfter = await readStockQty(db, productId);
            expect(stockAfter - stockBefore).toBe(-qty);

            // 2) Atomicité : exactement une entrée File_Sync « sale » porte le local_id de la vente.
            expect(await countSyncEntries(db, result.sale.id, 'sale')).toBe(1);
          } else {
            const result = await supplyService.recordSupply(CTX, {
              productId,
              qty,
              unitCostMinor,
              currency: CURRENCY,
              importCountry: isImport ? 'Chine' : null,
              supplier: isImport ? null : 'Grossiste local',
            });
            expect(result.ok).toBe(true);
            if (!result.ok) return;

            // 1) Variation signée exacte : le stock augmente d'EXACTEMENT q (Req. 13.5).
            const stockAfter = await readStockQty(db, productId);
            expect(stockAfter - stockBefore).toBe(qty);

            // 2) Atomicité : exactement une entrée File_Sync « supply » porte le local_id.
            expect(await countSyncEntries(db, result.supply.id, 'supply')).toBe(1);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
