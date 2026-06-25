// Saisie d'approvisionnement de stock (couche Data) — réapprovisionnement local/import.
//
// Feature: mobile-expo-rewrite — Phase E (UX Terrain V2 & nouveautés), tâche 23.1.
// Requirements:
//   - 13.1 : exiger de renseigner soit le Pays_Import, soit le Fournisseur (mutuellement exclusif).
//   - 13.2 : import étranger → exiger le Pays_Import et interdire le Fournisseur.
//   - 13.3 : achat local → exiger le Fournisseur et interdire le Pays_Import.
//   - 13.4 : quantité = entier 1..999 999 ; coût unitaire = entier en unités mineures
//            1..99 999 999 999 (jamais de flottant).
//   - 13.5 : WHEN un approvisionnement est enregistré, écrire l'opération en local (< 1 s),
//            incrémenter le stock local de l'article pour le magasin actif, puis l'ajouter à la
//            File_Sync, SANS exiger de connexion réseau.
//   - 13.6 : IF origine absente / renseignée pour les deux champs / quantité ou coût hors bornes,
//            rejeter l'enregistrement, conserver les données saisies, et n'effectuer AUCUNE
//            modification de stock ni d'entrée File_Sync.
//
// Conception (design.md § Data Models — `Supply`/`StockMovement`/`Product`) :
//   L'enregistrement d'un approvisionnement valide écrit, dans une **seule transaction SQLite
//   atomique**, la ligne `supply`, un `stock_movement` (delta signé POSITIF), l'incrément du
//   `stock_qty` de l'article pour le magasin actif (Req. 13.5), ET l'entrée `File_Sync`
//   (`kind: 'supply'`). Cette atomicité est exigée par la Property 2 (opération + entrée File_Sync
//   atomiques, Req. 3.4) et la Property 26 (variation de stock atomique avec l'entrée File_Sync).
//   C'est pourquoi ce service compose lui-même la transaction via `LocalDatabase.transaction`
//   (comme `SaleService`) plutôt que d'enchaîner plusieurs `BaseRepository.save`. L'enfilage
//   File_Sync réutilise la couture `SyncEnqueuer` (`SqliteSyncEnqueuer`), appelée À L'INTÉRIEUR
//   de cette transaction.
//
// Offline-first (Req. 13.5) : aucune I/O réseau n'est effectuée ici. L'écriture est purement
//   locale ; la propagation au backend est différée (File_Sync + moteur de sync, tâche 7). Aucun
//   message « connexion requise » n'est jamais produit.
//
// Isolation multi-tenant (Req. 7.1) : l'article réapprovisionné est lu filtré par `tenant_id` ET
//   `store_id` (un article d'un autre magasin est introuvable → `unknown_product`) ; la ligne
//   `supply`, le mouvement de stock et l'incrément portent le double contexte actif.
//
// Rejet sans effet (Req. 13.6) : la validation (domaine pur) précède toute écriture ; un brouillon
//   invalide retourne immédiatement sans ouvrir de transaction. Un article inconnu est détecté à
//   l'intérieur de la transaction par une simple LECTURE (aucune écriture n'a eu lieu) : le retour
//   anticipé valide alors une transaction vide (ni stock modifié, ni entrée File_Sync).
//
// Sécurité SQL (Req. 3.7) : toutes les valeurs sont liées via des placeholders `?` ; aucun texte
//   SQL n'est construit par concaténation de valeurs.

import {
  validateSupplyInput,
  type SupplyDraft,
  type SupplyField,
  type SupplyOrigin,
  type ValidatedSupplyInput,
} from '../domain/supply';
import type { Versioned } from '../domain/conflict';
import type {
  LocalDatabase,
  SqlBindValue,
  SqlRow,
  Transaction,
} from './local-database';
import { PRODUCT_TABLE, STOCK_MOVEMENT_TABLE } from './sale-service';
import type { IdFactory, SyncEnqueuer, TenantContext, TenantScoped } from './repository';

/** Nom de la table des approvisionnements (cohérent avec `schema.ts` / migration `0010_supply`). */
export const SUPPLY_TABLE = 'supply';

/**
 * Budget d'enregistrement local d'un approvisionnement (Req. 13.5). Exposé pour les tests ;
 * l'écriture locale est instantanée, ce budget sert de garde-fou (< 1 s).
 */
export const SUPPLY_LOCAL_PERSIST_BUDGET_MS = 1000;

/** Raison portée par un mouvement de stock issu d'un approvisionnement (incrément). */
export const SUPPLY_STOCK_MOVEMENT_REASON = 'supply';

/** Message FR : l'article réapprovisionné est introuvable dans le magasin actif (Req. 7.1). */
export const SUPPLY_UNKNOWN_PRODUCT_MESSAGE =
  "Aucun article correspondant n'a été trouvé pour ce magasin.";

/**
 * Approvisionnement tel que persisté : forme métier (`Supply`) + double contexte d'isolation
 * (`tenant_id` ET `store_id`) + champs de versionnement (réconciliation de sync).
 */
export interface StoredSupply extends TenantScoped, Versioned {
  readonly id: string;
  readonly productId: string;
  readonly qty: number;
  readonly unitCostMinor: number;
  readonly currency: string;
  readonly origin: SupplyOrigin;
  readonly createdAt: number;
}

/** Résultat de l'enregistrement d'un approvisionnement. */
export type RecordSupplyResult =
  | { readonly ok: true; readonly supply: StoredSupply; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly field: SupplyField;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'unknown_product';
      readonly message: string;
      readonly productId: string;
    };

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Horloge par défaut (epoch ms). */
const defaultNow = (): number => Date.now();

/** Options de construction du service d'approvisionnement. */
export interface SupplyServiceOptions {
  /** Base locale chiffrée (lecture/écriture, requêtes 100 % paramétrées — Req. 3.7). */
  readonly db: LocalDatabase;
  /**
   * Couture d'enfilage File_Sync (`SqliteSyncEnqueuer`). Appelée À L'INTÉRIEUR de la transaction
   * d'enregistrement afin de garantir l'atomicité « approvisionnement + entrée File_Sync ».
   */
  readonly syncEnqueuer: SyncEnqueuer;
  /** Fabrique d'identifiants (approvisionnement + mouvement de stock), injectable pour les tests. */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes) et mesure du temps d'enregistrement. */
  readonly now?: () => number;
}

/**
 * Service d'approvisionnement de stock (Req. 13.1 → 13.6).
 *
 * Offline-first et atomique : une saisie valide (origine mutuellement exclusive, quantité/coût
 * dans les bornes, devise ISO 4217) est écrite en local — ligne `supply` + mouvement de stock
 * (delta positif) + incrément du `stock_qty` du magasin actif + entrée File_Sync — dans une seule
 * transaction. Une saisie invalide est rejetée sans aucune écriture (Req. 13.6).
 */
export class SupplyService {
  private readonly db: LocalDatabase;
  private readonly syncEnqueuer: SyncEnqueuer;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: SupplyServiceOptions) {
    this.db = options.db;
    this.syncEnqueuer = options.syncEnqueuer;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? defaultNow;
  }

  /**
   * Enregistre un approvisionnement (Req. 13.1 → 13.6).
   *
   * Étapes :
   *  1. **Validation** (domaine pur, AVANT toute transaction) : origine ou-exclusif, quantité et
   *     coût dans les bornes entières, devise ISO 4217. Rejet → `validation` (champ fautif nommé
   *     en FR), aucune écriture, données conservées par l'appelant (Req. 13.6).
   *  2. Dans une SEULE transaction atomique :
   *     a. Vérifier que l'article existe dans le magasin actif (lecture isolée). Absent →
   *        `unknown_product` ; le retour anticipé valide une transaction vide (aucun effet).
   *     b. Insérer la ligne `supply`, un `stock_movement` (delta = +qty, raison « supply »),
   *        incrémenter le `stock_qty` de l'article pour le magasin actif (Req. 13.5), et enfiler
   *        l'entrée File_Sync `supply` — le tout atomiquement (Property 2 / Property 26).
   *
   * @param ctx   Contexte d'isolation actif (tenant + magasin).
   * @param draft Saisie brute de l'approvisionnement.
   */
  async recordSupply(ctx: TenantContext, draft: SupplyDraft): Promise<RecordSupplyResult> {
    const validation = validateSupplyInput(draft);
    if (!validation.valid) {
      // Rejet sans aucune écriture (ni stock, ni File_Sync) — Req. 13.6.
      return {
        ok: false,
        reason: 'validation',
        field: validation.field,
        message: validation.message,
      };
    }

    const input: ValidatedSupplyInput = validation.value;
    const startedAt = this.now();

    return this.db.transaction(async (tx) => {
      // a) L'article doit exister dans le magasin actif (isolation double niveau — Req. 7.1).
      //    Lecture seule : un retour ici ne laisse aucune écriture derrière lui (Req. 13.6).
      const exists = await productExists(tx, ctx, input.productId);
      if (!exists) {
        return {
          ok: false as const,
          reason: 'unknown_product' as const,
          message: SUPPLY_UNKNOWN_PRODUCT_MESSAGE,
          productId: input.productId,
        };
      }

      const at = this.now();
      const supply: StoredSupply = {
        id: typeof draft.id === 'string' && draft.id.length > 0 ? draft.id : this.idFactory(),
        productId: input.productId,
        qty: input.qty,
        unitCostMinor: input.unitCostMinor,
        currency: input.currency,
        origin: input.origin,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        createdAt: at,
        updatedAt: at,
        version: 1,
      };

      // 1) Ligne d'approvisionnement.
      await insertSupply(tx, supply);

      // 2) Mouvement de stock (delta POSITIF) + incrément du stock du magasin actif (Req. 13.5).
      await insertStockMovement(tx, {
        id: this.idFactory(),
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        productId: supply.productId,
        delta: supply.qty,
        reason: SUPPLY_STOCK_MOVEMENT_REASON,
        createdAt: at,
        updatedAt: at,
        version: 1,
      });
      await incrementStock(tx, ctx, supply.productId, supply.qty, at);

      // 3) Entrée File_Sync « supply » dans la MÊME transaction (atomicité — Property 2).
      await this.syncEnqueuer.enqueue(tx, {
        kind: 'supply',
        localId: supply.id,
        payload: JSON.stringify(toSupplyRow(supply)),
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
      });

      return { ok: true as const, supply, elapsedMs: this.now() - startedAt };
    });
  }

  /** Liste les approvisionnements du contexte actif (isolation tenant + magasin), récents d'abord. */
  async listSupplies(ctx: TenantContext): Promise<StoredSupply[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${SUPPLY_TABLE}
              WHERE tenant_id = ? AND store_id = ?
              ORDER BY created_at DESC, id ASC`,
        params: [ctx.tenantId, ctx.storeId],
      }),
    );
    return rows.map(fromSupplyRow);
  }

  /** Récupère un approvisionnement du contexte actif, ou `null` si absent/hors contexte. */
  async findSupply(ctx: TenantContext, id: string): Promise<StoredSupply | null> {
    const row = await this.db.transaction((tx) =>
      tx.get<SqlRow>({
        sql: `SELECT * FROM ${SUPPLY_TABLE}
              WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [id, ctx.tenantId, ctx.storeId],
      }),
    );
    return row ? fromSupplyRow(row) : null;
  }

  /**
   * Lit le stock local d'un article pour le contexte actif (utilitaire de consultation / tests).
   * @returns le `stock_qty`, ou `null` si l'article n'existe pas dans le magasin actif.
   */
  async stockQtyOf(ctx: TenantContext, productId: string): Promise<number | null> {
    const row = await this.db.transaction((tx) =>
      tx.get<SqlRow>({
        sql: `SELECT stock_qty FROM ${PRODUCT_TABLE}
              WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [productId, ctx.tenantId, ctx.storeId],
      }),
    );
    return row ? Number(row['stock_qty']) : null;
  }
}

// ---------------------------------------------------------------------------------------------
// Sérialisation / écritures paramétrées (Req. 3.7)
// ---------------------------------------------------------------------------------------------

/** Mouvement de stock tel que persisté (forme Data complète). */
interface StockMovementRow extends TenantScoped {
  readonly id: string;
  readonly productId: string;
  readonly delta: number;
  readonly reason: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly version: number;
}

/**
 * Sérialise un approvisionnement en colonnes -> valeurs liables. L'origine (union discriminée) est
 * aplatie en `origin_type` + (`import_country` XOR `supplier`) ; l'autre colonne reste `null`.
 */
function toSupplyRow(supply: StoredSupply): Readonly<Record<string, SqlBindValue>> {
  return {
    id: supply.id,
    tenant_id: supply.tenantId,
    store_id: supply.storeId,
    product_id: supply.productId,
    qty: supply.qty,
    unit_cost_minor: supply.unitCostMinor,
    currency: supply.currency,
    origin_type: supply.origin.type,
    import_country: supply.origin.type === 'import' ? supply.origin.importCountry : null,
    supplier: supply.origin.type === 'local' ? supply.origin.supplier : null,
    created_at: supply.createdAt,
    updated_at: supply.updatedAt,
    version: supply.version,
  };
}

/** Reconstruit l'origine (union discriminée) depuis les colonnes aplaties d'une ligne SQL. */
function originFromRow(row: SqlRow): SupplyOrigin {
  const type = String(row['origin_type']);
  if (type === 'import') {
    return { type: 'import', importCountry: String(row['import_country']) };
  }
  return { type: 'local', supplier: String(row['supplier']) };
}

/** Reconstruit un `StoredSupply` depuis une ligne SQL. */
function fromSupplyRow(row: SqlRow): StoredSupply {
  return {
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    productId: String(row['product_id']),
    qty: Number(row['qty']),
    unitCostMinor: Number(row['unit_cost_minor']),
    currency: String(row['currency']),
    origin: originFromRow(row),
    createdAt: Number(row['created_at']),
    updatedAt: Number(row['updated_at']),
    version: Number(row['version']),
  };
}

/** Indique si un article existe dans le magasin actif (lecture isolée double niveau — Req. 7.1). */
async function productExists(
  tx: Transaction,
  ctx: TenantContext,
  productId: string,
): Promise<boolean> {
  const row = await tx.get<SqlRow>({
    sql: `SELECT id FROM ${PRODUCT_TABLE}
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [productId, ctx.tenantId, ctx.storeId],
  });
  return row !== null;
}

/** Insère la ligne d'approvisionnement (toutes valeurs liées en paramètres — Req. 3.7). */
async function insertSupply(tx: Transaction, supply: StoredSupply): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${SUPPLY_TABLE}
            (id, tenant_id, store_id, product_id, qty, unit_cost_minor, currency,
             origin_type, import_country, supplier, created_at, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      supply.id,
      supply.tenantId,
      supply.storeId,
      supply.productId,
      supply.qty,
      supply.unitCostMinor,
      supply.currency,
      supply.origin.type,
      supply.origin.type === 'import' ? supply.origin.importCountry : null,
      supply.origin.type === 'local' ? supply.origin.supplier : null,
      supply.createdAt,
      supply.updatedAt,
      supply.version,
    ],
  });
}

/** Insère un mouvement de stock (toutes valeurs liées en paramètres — Req. 3.7). */
async function insertStockMovement(tx: Transaction, movement: StockMovementRow): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${STOCK_MOVEMENT_TABLE}
            (id, tenant_id, store_id, product_id, delta, reason, created_at, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      movement.id,
      movement.tenantId,
      movement.storeId,
      movement.productId,
      movement.delta,
      movement.reason,
      movement.createdAt,
      movement.updatedAt,
      movement.version,
    ],
  });
}

/**
 * Incrémente le stock local d'un article pour le magasin actif (Req. 13.5), de façon atomique,
 * et incrémente la version (réconciliation de sync). Filtré par le double contexte (Req. 7.1).
 * Toutes les valeurs sont liées en paramètres (Req. 3.7).
 */
async function incrementStock(
  tx: Transaction,
  ctx: TenantContext,
  productId: string,
  qty: number,
  at: number,
): Promise<void> {
  await tx.run({
    sql: `UPDATE ${PRODUCT_TABLE}
          SET stock_qty = stock_qty + ?, updated_at = ?, version = version + 1
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [qty, at, productId, ctx.tenantId, ctx.storeId],
  });
}
