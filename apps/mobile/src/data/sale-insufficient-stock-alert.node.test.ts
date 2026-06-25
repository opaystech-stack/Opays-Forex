/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — tâche 13.4.
 *
 * Feature: mobile-expo-rewrite, Property 27: Vente malgré stock insuffisant + alerte — Pour toute
 * vente dont la quantité dépasse le stock local disponible, la vente est néanmoins enregistrée
 * localement et une alerte de stock est émise au responsable.
 *
 * **Validates: Requirements 10.9**
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) :
 * vraies transactions, vraies requêtes paramétrées, migrations réelles (tables `product`, `sale`,
 * `stock_movement`, `sync_queue`). Aucun simulacre de données. Le récepteur d'alertes
 * (`StockAlertSink`) est une couture capturante (mémorise les alertes émises) afin d'observer
 * l'émission de l'alerte au responsable sans dépendance UI.
 *
 * Pour chaque itération, un article frais est ensemencé avec un stock local `available` (≥ 0),
 * puis on vend une quantité `qty` STRICTEMENT supérieure à `available` (stock insuffisant garanti
 * par construction du générateur). On vérifie :
 *   1. la vente est **néanmoins enregistrée** localement (`result.ok` + présente dans `listSales`),
 *      avec l'entrée File_Sync « sale » et le mouvement de stock attendus, et le stock local passe
 *      en découvert exact (`available − qty`) ;
 *   2. **exactement une alerte** de stock `insufficient_stock` est émise au responsable, portant le
 *      double contexte d'isolation (tenant + magasin), l'id de la vente, et le manque exact
 *      (`requestedQty = qty`, `availableQty = available`, `shortfallQty = qty − available > 0`).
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
import {
  PRODUCT_TABLE,
  STOCK_MOVEMENT_TABLE,
  SaleService,
  type StockAlert,
  type StockAlertSink,
} from './sale-service';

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
 * Bornes choisies pour garantir des ventes TOUJOURS valides (la propriété porte sur l'insuffisance
 * de stock, pas sur la validation des montants, couverte ailleurs) :
 *  - `qty` ≤ 10 000 et `priceMinor` ≤ 1 000 000 ⇒ total ≤ 10^10 < 999 999 999 999 (montant valide).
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

/** Compte les entrées File_Sync « sale » portant ce `local_id`. */
async function countSaleSyncEntries(db: InMemoryLocalDatabase, localId: string): Promise<number> {
  const rows = await db.transaction((tx) =>
    tx.all<SqlRow>({
      sql: `SELECT local_id FROM sync_queue WHERE local_id = ? AND kind = ?`,
      params: [localId, 'sale'],
    }),
  );
  return rows.length;
}

/** Compte les mouvements de stock portant ce `product_id`. */
async function countStockMovements(db: InMemoryLocalDatabase, productId: string): Promise<number> {
  const rows = await db.transaction((tx) =>
    tx.all<SqlRow>({
      sql: `SELECT id FROM ${STOCK_MOVEMENT_TABLE} WHERE product_id = ?`,
      params: [productId],
    }),
  );
  return rows.length;
}

describe('Property 27 — Vente malgré stock insuffisant + alerte (tâche 13.4)', () => {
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
    // Couture capturante : mémorise chaque alerte émise au responsable.
    stockAlertSink = { alertInsufficientStock: (a) => void alerts.push(a) };
    service = new SaleService({ db, syncEnqueuer, stockAlertSink, idFactory, now: () => FIXED_NOW });
  });

  afterEach(async () => {
    await db.close();
  });

  it('toute vente qty > stock disponible est néanmoins enregistrée et émet une alerte au responsable', async () => {
    let counter = 0;

    await fc.assert(
      fc.asyncProperty(
        // Stock local disponible avant la vente (peut être 0).
        fc.integer({ min: 0, max: MAX_QTY - 1 }),
        // Manque strictement positif : la quantité vendue dépasse le stock disponible.
        fc.integer({ min: 1, max: MAX_QTY }),
        // Prix_Initial (= prix de vente par défaut), borné pour un total valide.
        fc.integer({ min: 1, max: MAX_PRICE_MINOR }),
        async (available, shortfall, priceMinor) => {
          // Quantité vendue STRICTEMENT supérieure au stock disponible (insuffisance garantie).
          const qty = available + shortfall;

          // Article frais propre à l'itération (mesure d'une insuffisance isolée).
          const productId = `prod-${counter++}`;
          await db.transaction((tx) => seedProduct(tx, productId, priceMinor, available));

          alerts = [];
          stockAlertSink.alertInsufficientStock = (a) => void alerts.push(a);
          service = new SaleService({
            db,
            syncEnqueuer: new SqliteSyncEnqueuer(() => FIXED_NOW),
            stockAlertSink,
            idFactory: (): string => `id-${++seq}`,
            now: () => FIXED_NOW,
          });

          const result = await service.confirmSale(CTX, {
            source: 'touch',
            lines: [{ productId, qty }],
          });

          // 1) La vente est NÉANMOINS enregistrée localement (Req. 10.9).
          expect(result.ok).toBe(true);
          if (!result.ok) return;

          const stored = await service.listSales(CTX);
          expect(stored.some((s) => s.id === result.sale.id)).toBe(true);
          // File_Sync « sale » + mouvement de stock écrits comme pour toute vente.
          expect(await countSaleSyncEntries(db, result.sale.id)).toBe(1);
          expect(await countStockMovements(db, productId)).toBe(1);
          // Le stock local passe en découvert exact (available − qty).
          expect(await readStockQty(db, productId)).toBe(available - qty);

          // 2) Exactement une alerte de stock est émise au responsable, avec le manque exact.
          expect(alerts).toHaveLength(1);
          const alert = alerts[0];
          expect(alert?.type).toBe('insufficient_stock');
          expect(alert?.saleId).toBe(result.sale.id);
          expect(alert?.tenantId).toBe(CTX.tenantId);
          expect(alert?.storeId).toBe(CTX.storeId);
          expect(alert?.shortfalls).toEqual([
            {
              productId,
              requestedQty: qty,
              availableQty: available,
              shortfallQty: qty - available,
            },
          ]);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
