// Création et confirmation de vente (couche Data) — point de vente (POS) tactile et vocal.
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 13.1.
// Requirements:
//   - 10.1 : permettre la création d'une vente par saisie tactile au POS.
//   - 10.2 : permettre la création d'une vente par saisie vocale (couture Voice_Gatekeeper).
//   - 10.3 : WHEN une vente est confirmée, enregistrer la vente en local (< 2 s) puis l'ajouter
//            à la File_Sync.
//   - 10.4 : montants de vente = entier en unités mineures (1..999 999 999 999) + code ISO 4217.
//   - 10.5 : exclure toute représentation flottante des montants.
//   - 10.6 : WHEN une vente est enregistrée, décrémenter le stock local de l'article vendu pour
//            le magasin actif.
//   - 10.7 : hors réseau, permettre la création/confirmation d'une vente sans « connexion
//            requise » (parcours réalisable en < 10 s).
//   - 10.8 : (saisie vocale non reconnue) — la non-reconnaissance produit un brouillon vide /
//            rejeté en amont (Voice_Gatekeeper, tâche 24) ; ce service ne crée aucune vente si le
//            brouillon est vide ou invalide (`buildSale` rejette).
//
// Conception (design.md § Data Models — `Sale`/`SaleLine`/`StockMovement`/`Product`) :
//   La confirmation d'une vente écrit, dans une **seule transaction SQLite atomique**, la ligne
//   `sale`, un `stock_movement` par ligne (delta signé négatif), le décrément du `stock_qty` de
//   l'article pour le magasin actif, ET l'entrée `File_Sync` (`kind: 'sale'`). Cette atomicité est
//   exigée par la Property 2 (opération + entrée File_Sync atomiques, Req. 3.4) et la Property 26
//   (variation de stock atomique avec l'entrée File_Sync, Req. 10.6). C'est pourquoi ce service
//   compose lui-même la transaction via `LocalDatabase.transaction` plutôt que d'enchaîner
//   plusieurs `BaseRepository.save` (qui ouvrent chacun leur propre transaction et ne peuvent donc
//   pas garantir l'atomicité sur plusieurs tables). L'enfilage File_Sync réutilise néanmoins la
//   couture `SyncEnqueuer` (`SqliteSyncEnqueuer`), appelée À L'INTÉRIEUR de cette transaction.
//
// Offline-first (Req. 10.7) : aucune I/O réseau n'est effectuée ici. L'écriture est purement
//   locale ; la propagation au backend est différée (File_Sync + moteur de sync, tâche 7). Aucun
//   message « connexion requise » n'est jamais produit.
//
// Isolation multi-tenant (Req. 7.1) : les triplets de prix sont lus filtrés par `tenant_id` ET
//   `store_id` (un article d'un autre magasin est introuvable → `unknown_product`) ; la vente, les
//   mouvements de stock et le décrément portent le double contexte actif.
//
// Sécurité SQL (Req. 3.7) : toutes les valeurs sont liées via des placeholders `?` ; aucun texte
//   SQL n'est construit par concaténation de valeurs.
//
// Stock insuffisant (Req. 10.9 — tâche 13.2) : si la quantité vendue dépasse le stock local
//   disponible du magasin actif, la vente est NÉANMOINS enregistrée (le stock local peut passer en
//   découvert / négatif — la réalité terrain prime, offline-first), puis une alerte de stock est
//   émise au responsable via la couture injectable `StockAlertSink` (modelée sur `SyncAlertSink`).
//   L'alerte est émise APRÈS le commit de la transaction et n'est JAMAIS bloquante : toute exception
//   du récepteur est neutralisée afin de ne pas compromettre la vente enregistrée.
//
// Hors périmètre 13.1/13.2 : le blocage d'un prix sous le Prix_Plancher et la Demande_Autorisation_
//   Reduction relèvent de la tâche 21.

import type { PriceTriplet } from '../domain/price-policy';
import { partitionNegotiatedDraft, type BlockedDraftLine } from '../domain/price-authorization';
import {
  buildSale,
  type Sale,
  type SaleBuildError,
  type SaleDraft,
} from '../domain/sale';
import type {
  LocalDatabase,
  SqlBindValue,
  SqlRow,
  Transaction,
} from './local-database';
import type {
  IdFactory,
  SyncEnqueuer,
  TenantContext,
  TenantScoped,
} from './repository';

/** Nom de la table des ventes (cohérent avec `schema.ts` / migration `0008_sale`). */
export const SALE_TABLE = 'sale';

/** Nom de la table des mouvements de stock (cohérent avec `schema.ts` / `0009_stock_movement`). */
export const STOCK_MOVEMENT_TABLE = 'stock_movement';

/** Nom de la table des articles (cohérent avec `schema.ts` / migration `0007_product`). */
export const PRODUCT_TABLE = 'product';

/**
 * Budget d'enregistrement local d'une vente confirmée (Req. 10.3). Exposé pour les tests ;
 * l'écriture locale est instantanée, ce budget sert de garde-fou.
 */
export const SALE_LOCAL_PERSIST_BUDGET_MS = 2000;

/** Raison portée par un mouvement de stock issu d'une vente (décrément). */
export const SALE_STOCK_MOVEMENT_REASON = 'sale';

/**
 * Vente telle que persistée : forme métier (`Sale`) + double contexte d'isolation
 * (`tenant_id` ET `store_id`) exigé par la convention multi-tenant.
 */
export interface StoredSale extends Sale, TenantScoped {}

/**
 * Détail d'une ligne de vente dont la quantité dépasse le stock local disponible (Req. 10.9).
 *
 * `availableQty` est le `stock_qty` lu AVANT le décrément ; il peut déjà être ≤ 0 (découvert
 * antérieur). `shortfallQty = requestedQty - availableQty` est strictement positif.
 */
export interface StockShortfall {
  readonly productId: string;
  /** Quantité vendue (issue de la ligne validée). */
  readonly requestedQty: number;
  /** Stock local disponible avant la vente (peut être ≤ 0). */
  readonly availableQty: number;
  /** Manque effectif = `requestedQty - availableQty` (> 0). */
  readonly shortfallQty: number;
}

/**
 * Alerte émise au responsable lorsqu'une vente est enregistrée malgré un stock local insuffisant
 * (Req. 10.9). Catégorie distincte de l'alerte de synchronisation (`SyncErrorAlert`).
 */
export interface StockAlert {
  /** Marqueur de catégorie d'alerte. */
  readonly type: 'insufficient_stock';
  /** Vente concernée (déjà enregistrée localement). */
  readonly saleId: string;
  /** Double contexte d'isolation (responsable du tenant + magasin actif). */
  readonly tenantId: string;
  readonly storeId: string;
  /** Lignes dont la quantité a dépassé le stock local disponible (≥ 1 entrée). */
  readonly shortfalls: readonly StockShortfall[];
}

/**
 * Récepteur d'alertes de stock (abstraction de la couche présentation / notifications).
 *
 * COUTURE injectable et mockable, cohérente avec `SyncAlertSink` : le service n'affiche rien
 * lui-même (aucune dépendance UI). Si fournie, elle est invoquée APRÈS le commit d'une vente
 * enregistrée malgré un stock local insuffisant (Req. 10.9). L'enregistrement de la vente n'est
 * jamais bloqué par l'alerte ; toute exception du récepteur est neutralisée.
 */
export interface StockAlertSink {
  /** Signale au responsable une vente enregistrée malgré un stock insuffisant. Ne doit pas lever. */
  alertInsufficientStock(alert: StockAlert): void | Promise<void>;
}

/** Résultat de la confirmation d'une vente. */
export type ConfirmSaleResult =
  | { readonly ok: true; readonly sale: StoredSale; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: 'build';
      readonly error: SaleBuildError;
      readonly message: string;
      /** Article fautif le cas échéant (article inconnu, quantité/prix invalide). */
      readonly productId?: string;
    };

/**
 * Résultat de {@link SaleService.confirmNegotiatedSale} (Req. 11.9).
 *
 * - succès : la vente des lignes validables est écrite ; `blocked` liste les lignes restées
 *   bloquées sous le Prix_Plancher (sans dérogation accordée) ;
 * - `all_blocked` : toutes les lignes (avec article connu) sont bloquées — aucune écriture ;
 * - `build` : la construction de la vente des lignes validables a échoué (article inconnu,
 *   quantité/prix/devise invalide) — aucune écriture.
 */
export type ConfirmNegotiatedSaleResult =
  | {
      readonly ok: true;
      readonly sale: StoredSale;
      readonly blocked: readonly BlockedDraftLine[];
      readonly elapsedMs: number;
    }
  | {
      readonly ok: false;
      readonly reason: 'all_blocked';
      readonly blocked: readonly BlockedDraftLine[];
    }
  | {
      readonly ok: false;
      readonly reason: 'build';
      readonly error: SaleBuildError;
      readonly message: string;
      readonly productId?: string;
      readonly blocked: readonly BlockedDraftLine[];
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

/** Options de construction du service de ventes. */
export interface SaleServiceOptions {
  /** Base locale chiffrée (lecture/écriture, requêtes 100 % paramétrées — Req. 3.7). */
  readonly db: LocalDatabase;
  /**
   * Couture d'enfilage File_Sync (`SqliteSyncEnqueuer`). Appelée À L'INTÉRIEUR de la transaction
   * de confirmation afin de garantir l'atomicité « vente + entrée File_Sync » (Property 2).
   */
  readonly syncEnqueuer: SyncEnqueuer;
  /**
   * Récepteur d'alertes de stock (Req. 10.9). Optionnel. Invoqué APRÈS le commit lorsqu'une vente
   * est enregistrée malgré un stock local insuffisant. Modelé sur `SyncAlertSink`.
   */
  readonly stockAlertSink?: StockAlertSink;
  /** Fabrique d'identifiants (vente + mouvements de stock) injectable pour des tests déterministes. */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes) et mesure du temps d'enregistrement. */
  readonly now?: () => number;
}

/**
 * Service de point de vente (Req. 10.1 → 10.7).
 *
 * Offline-first et atomique : la confirmation d'une vente (issue d'une saisie tactile ou vocale —
 * couture `SaleDraft.source`) construit une vente validée (montants en `Money`, prix unitaire par
 * défaut = Prix_Initial via la politique de prix), puis écrit en local — vente + mouvements de
 * stock + décrément du stock du magasin actif + entrée File_Sync — dans une seule transaction.
 */
export class SaleService {
  private readonly db: LocalDatabase;
  private readonly syncEnqueuer: SyncEnqueuer;
  private readonly stockAlertSink?: StockAlertSink;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: SaleServiceOptions) {
    this.db = options.db;
    this.syncEnqueuer = options.syncEnqueuer;
    this.stockAlertSink = options.stockAlertSink;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? defaultNow;
  }

  /**
   * Confirme une vente (Req. 10.3, 10.6, 10.7).
   *
   * Étapes (toutes dans une SEULE transaction atomique) :
   *  1. Charge les triplets de prix des articles référencés, filtrés par le contexte actif
   *     (isolation tenant + magasin).
   *  2. Construit la vente validée (`buildSale`, domaine pur) : au moins une ligne, articles
   *     connus, quantités/prix valides, devise unique ISO 4217, prix par défaut = Prix_Initial.
   *     En cas de rejet, **aucune écriture** n'est effectuée (Req. 10.8).
   *  3. Insère la ligne `sale`, un `stock_movement` par ligne (delta = −qty), décrémente le
   *     `stock_qty` de chaque article pour le magasin actif (Req. 10.6), et enfile l'entrée
   *     File_Sync `sale` (Req. 10.3) — le tout atomiquement (Property 2 / Property 26).
   *
   * @param ctx   Contexte d'isolation actif (tenant + magasin).
   * @param draft Brouillon de vente (saisie tactile au POS ou vocale via Voice_Gatekeeper).
   */
  async confirmSale(ctx: TenantContext, draft: SaleDraft): Promise<ConfirmSaleResult> {
    const startedAt = this.now();
    let shortfalls: readonly StockShortfall[] = [];
    let saleId: string | null = null;

    const result = await this.db.transaction<ConfirmSaleResult>(async (tx) => {
      const productIds = dedupe(draft.lines.map((line) => line.productId));
      const priceByProductId = await this.loadPriceTriplets(tx, ctx, productIds);

      const build = buildSale(draft, priceByProductId, {
        now: this.now,
        idFactory: this.idFactory,
      });
      if (!build.ok) {
        // Aucune écriture n'a encore eu lieu : retourner ici valide une transaction vide.
        return build.productId === undefined
          ? { ok: false, reason: 'build', error: build.error, message: build.message }
          : {
              ok: false,
              reason: 'build',
              error: build.error,
              message: build.message,
              productId: build.productId,
            };
      }

      const stored: StoredSale = {
        ...build.sale,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
      };

      shortfalls = await this.persistConfirmedSale(tx, ctx, stored);
      saleId = stored.id;

      return { ok: true, sale: stored, elapsedMs: this.now() - startedAt };
    });

    // Après commit : alerter le responsable d'un stock insuffisant (Req. 10.9), sans bloquer.
    if (result.ok && saleId !== null && shortfalls.length > 0) {
      await this.emitStockAlert({
        type: 'insufficient_stock',
        saleId,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        shortfalls,
      });
    }

    return result;
  }

  /**
   * Confirme une vente en **respectant le blocage des prix sous le Prix_Plancher** et la
   * Demande_Autorisation_Reduction (Req. 11.4, 11.6 → 11.9).
   *
   * Chaque ligne du brouillon est évaluée vis-à-vis du Prix_Plancher de son article et de son
   * `negotiationStatus` (cf. {@link partitionNegotiatedDraft}) :
   *  - une ligne ≥ Prix_Plancher, ou sous le plancher avec une dérogation **accordée**
   *    (`authorized`), est **validable** ;
   *  - une ligne sous le plancher sans accord (`none` / `pending_authorization` / `refused`) est
   *    **bloquée** : elle est exclue de la vente enregistrée **sans empêcher** la validation des
   *    autres lignes ni l'enregistrement local (Req. 11.9), y compris hors ligne (aucune I/O
   *    réseau).
   *
   * Si **aucune** ligne n'est validable, aucune écriture n'est effectuée et le résultat est
   * `all_blocked` (les lignes bloquées sont retournées pour l'affichage du bouton de demande).
   * Sinon, la vente des lignes validables est écrite atomiquement (vente + mouvements de stock +
   * décrément + File_Sync), et les lignes bloquées sont retournées séparément.
   *
   * @param ctx   Contexte d'isolation actif (tenant + magasin).
   * @param draft Brouillon de vente (les lignes peuvent porter un `negotiationStatus`).
   */
  async confirmNegotiatedSale(
    ctx: TenantContext,
    draft: SaleDraft,
  ): Promise<ConfirmNegotiatedSaleResult> {
    const startedAt = this.now();
    let shortfalls: readonly StockShortfall[] = [];
    let saleId: string | null = null;

    const result = await this.db.transaction<ConfirmNegotiatedSaleResult>(async (tx) => {
      const productIds = dedupe(draft.lines.map((line) => line.productId));
      const priceByProductId = await this.loadPriceTriplets(tx, ctx, productIds);

      const { validatable, blocked } = partitionNegotiatedDraft(draft.lines, priceByProductId);

      // Toutes les lignes (avec article connu) sont bloquées : aucune écriture (Req. 11.9).
      if (validatable.length === 0) {
        return { ok: false, reason: 'all_blocked', blocked };
      }

      const build = buildSale({ ...draft, lines: validatable }, priceByProductId, {
        now: this.now,
        idFactory: this.idFactory,
      });
      if (!build.ok) {
        return build.productId === undefined
          ? { ok: false, reason: 'build', error: build.error, message: build.message, blocked }
          : {
              ok: false,
              reason: 'build',
              error: build.error,
              message: build.message,
              productId: build.productId,
              blocked,
            };
      }

      const stored: StoredSale = {
        ...build.sale,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
      };

      shortfalls = await this.persistConfirmedSale(tx, ctx, stored);
      saleId = stored.id;

      return { ok: true, sale: stored, blocked, elapsedMs: this.now() - startedAt };
    });

    // Après commit : alerter le responsable d'un stock insuffisant (Req. 10.9), sans bloquer.
    if (result.ok && saleId !== null && shortfalls.length > 0) {
      await this.emitStockAlert({
        type: 'insufficient_stock',
        saleId,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        shortfalls,
      });
    }

    return result;
  }

  /**
   * Écrit, dans la transaction fournie, une vente confirmée : la ligne `sale`, un `stock_movement`
   * par ligne (delta = −qty) avec décrément du stock du magasin actif (Req. 10.6), et l'entrée
   * File_Sync `sale` (Req. 10.3) — le tout atomiquement (Property 2 / Property 26).
   *
   * Détecte aussi les lignes dont la quantité dépasse le stock local disponible (Req. 10.9) : la
   * vente est NÉANMOINS enregistrée (le stock peut passer en découvert), et les manques sont
   * retournés pour permettre à l'appelant d'émettre l'alerte de stock APRÈS le commit.
   *
   * @returns la liste des manques de stock (vide si tout le stock était suffisant).
   */
  private async persistConfirmedSale(
    tx: Transaction,
    ctx: TenantContext,
    stored: StoredSale,
  ): Promise<StockShortfall[]> {
      // 1) Ligne de vente.
      await insertSale(tx, stored);

      // 2) Mouvements de stock (delta négatif) + décrément du stock du magasin actif (Req. 10.6).
      //    Si le stock local est insuffisant, la vente est néanmoins enregistrée (Req. 10.9) ;
      //    le manque est collecté pour émettre l'alerte de stock au responsable après le commit.
      const shortfalls: StockShortfall[] = [];
      for (const line of stored.lines) {
        const at = this.now();

        // Lecture du stock disponible AVANT décrément (Req. 10.9). `null` ne devrait pas survenir
        // (article validé par `buildSale`) ; par sûreté, on n'émet alors aucune alerte.
        const availableQty = await readStockQty(tx, ctx, line.productId);
        if (availableQty !== null && line.qty > availableQty) {
          shortfalls.push({
            productId: line.productId,
            requestedQty: line.qty,
            availableQty,
            shortfallQty: line.qty - availableQty,
          });
        }

        await insertStockMovement(tx, {
          id: this.idFactory(),
          tenantId: ctx.tenantId,
          storeId: ctx.storeId,
          productId: line.productId,
          delta: -line.qty,
          reason: SALE_STOCK_MOVEMENT_REASON,
          createdAt: at,
          updatedAt: at,
          version: 1,
        });
        await decrementStock(tx, ctx, line.productId, line.qty, at);
      }

      // 3) Entrée File_Sync « sale » dans la MÊME transaction (atomicité — Property 2).
      await this.syncEnqueuer.enqueue(tx, {
        kind: 'sale',
        localId: stored.id,
        payload: JSON.stringify(toSaleRow(stored)),
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
      });

      return shortfalls;
  }

  /**
   * Émet une alerte de stock au responsable (Req. 10.9) via la couture `StockAlertSink`, APRÈS le
   * commit de la vente. L'alerte ne doit JAMAIS compromettre la vente enregistrée : toute exception
   * du récepteur est neutralisée (cohérent avec `SyncEngine.notifyError`).
   */
  private async emitStockAlert(alert: StockAlert): Promise<void> {
    if (!this.stockAlertSink) {
      return;
    }
    try {
      await this.stockAlertSink.alertInsufficientStock(alert);
    } catch (error) {
      // L'échec d'une notification ne doit pas faire échouer la vente déjà enregistrée (Req. 10.9) :
      // on journalise l'anomalie de remise de l'alerte de stock.
      console.warn('Échec de remise de l’alerte de stock.', error);
    }
  }

  /** Liste les ventes du contexte actif (isolation tenant + magasin), plus récentes d'abord. */
  async listSales(ctx: TenantContext): Promise<StoredSale[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${SALE_TABLE}
              WHERE tenant_id = ? AND store_id = ?
              ORDER BY created_at DESC, id ASC`,
        params: [ctx.tenantId, ctx.storeId],
      }),
    );
    return rows.map(fromSaleRow);
  }

  /** Récupère une vente du contexte actif, ou `null` si absente/hors contexte. */
  async findSale(ctx: TenantContext, id: string): Promise<StoredSale | null> {
    const row = await this.db.transaction((tx) =>
      tx.get<SqlRow>({
        sql: `SELECT * FROM ${SALE_TABLE}
              WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [id, ctx.tenantId, ctx.storeId],
      }),
    );
    return row ? fromSaleRow(row) : null;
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

  /**
   * Charge les triplets de prix des articles référencés, filtrés par le contexte actif
   * (isolation double niveau — Req. 7.1). Un article d'un autre tenant/magasin est absent de la
   * carte retournée → `buildSale` le rejettera (`unknown_product`).
   */
  private async loadPriceTriplets(
    tx: Transaction,
    ctx: TenantContext,
    productIds: readonly string[],
  ): Promise<Map<string, PriceTriplet>> {
    const map = new Map<string, PriceTriplet>();
    for (const productId of productIds) {
      const row = await tx.get<SqlRow>({
        sql: `SELECT cost_minor, floor_minor, initial_minor, currency FROM ${PRODUCT_TABLE}
              WHERE id = ? AND tenant_id = ? AND store_id = ?`,
        params: [productId, ctx.tenantId, ctx.storeId],
      });
      if (row !== null) {
        map.set(productId, {
          costMinor: Number(row['cost_minor']),
          floorMinor: Number(row['floor_minor']),
          initialMinor: Number(row['initial_minor']),
          currency: String(row['currency']),
        });
      }
    }
    return map;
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

/** Sérialise une vente en colonnes -> valeurs liables (lignes en JSON — round-trip Property 5). */
function toSaleRow(sale: StoredSale): Readonly<Record<string, SqlBindValue>> {
  return {
    id: sale.id,
    tenant_id: sale.tenantId,
    store_id: sale.storeId,
    created_at: sale.createdAt,
    lines: JSON.stringify(sale.lines),
    total_minor: sale.totalMinor,
    currency: sale.currency,
    updated_at: sale.createdAt,
    version: 1,
  };
}

/** Reconstruit une `StoredSale` depuis une ligne SQL (désérialise les lignes JSON). */
function fromSaleRow(row: SqlRow): StoredSale {
  return {
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    createdAt: Number(row['created_at']),
    lines: JSON.parse(String(row['lines'])),
    totalMinor: Number(row['total_minor']),
    currency: String(row['currency']),
  };
}

/** Insère la ligne de vente (toutes valeurs liées en paramètres — Req. 3.7). */
async function insertSale(tx: Transaction, sale: StoredSale): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${SALE_TABLE}
            (id, tenant_id, store_id, created_at, lines, total_minor, currency, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      sale.id,
      sale.tenantId,
      sale.storeId,
      sale.createdAt,
      JSON.stringify(sale.lines),
      sale.totalMinor,
      sale.currency,
      sale.createdAt,
      1,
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
 * Lit le `stock_qty` d'un article pour le contexte actif, dans la transaction fournie (Req. 10.9).
 * Filtré par le double contexte (Req. 7.1). Valeur liée en paramètre (Req. 3.7).
 * @returns le `stock_qty` courant, ou `null` si l'article n'existe pas dans le magasin actif.
 */
async function readStockQty(
  tx: Transaction,
  ctx: TenantContext,
  productId: string,
): Promise<number | null> {
  const row = await tx.get<SqlRow>({
    sql: `SELECT stock_qty FROM ${PRODUCT_TABLE}
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [productId, ctx.tenantId, ctx.storeId],
  });
  return row ? Number(row['stock_qty']) : null;
}

/**
 * Décrémente le stock local d'un article pour le magasin actif (Req. 10.6), de façon atomique,
 * et incrémente la version (réconciliation de sync). Filtré par le double contexte (Req. 7.1).
 * Toutes les valeurs sont liées en paramètres (Req. 3.7).
 */
async function decrementStock(
  tx: Transaction,
  ctx: TenantContext,
  productId: string,
  qty: number,
  at: number,
): Promise<void> {
  await tx.run({
    sql: `UPDATE ${PRODUCT_TABLE}
          SET stock_qty = stock_qty - ?, updated_at = ?, version = version + 1
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [qty, at, productId, ctx.tenantId, ctx.storeId],
  });
}

/** Déduplique en conservant l'ordre d'apparition. */
function dedupe(values: readonly string[]): string[] {
  return Array.from(new Set(values));
}
