import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';
import type { Currency } from '../../common/domain/money';

/** Origine d'un Brouillon_Alimentation. */
export type StockFeedDraftSource = 'WHATSAPP' | 'MOBILE';

/**
 * Article_Extrait persisté dans un Brouillon_Alimentation.
 *
 * Forme JSON documentée et typée (aucun cast non vérifié — la validation est faite par le
 * service via `isStockFeedDraftItem` avant écriture/lecture).
 *
 * - `label`         : libellé de l'article extrait.
 * - `quantity`      : quantité entière (> 0 à la validation en Mouvement_Stock_IN).
 * - `unitCostMinor` : coût unitaire d'achat en entier d'unités mineures (Money), jamais flottant
 *                     ni négatif. `null` tant que non renseigné (la validation bloque l'entrée
 *                     en stock tant que `unitCostMinor` est absent, R11.4/R14.6).
 * - `currency`      : code devise du `unitCostMinor`.
 * - `productId`     : produit du Catalogue rattaché par Fuzzy_Match (optionnel).
 */
export interface StockFeedDraftItem {
  label: string;
  quantity: number;
  unitCostMinor: number | null;
  currency: Currency;
  productId?: string | null;
}

/** Garde de type validant la forme d'un `StockFeedDraftItem` désérialisé (parsing robuste). */
export function isStockFeedDraftItem(value: unknown): value is StockFeedDraftItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  const labelOk = typeof item.label === 'string';
  const quantityOk = typeof item.quantity === 'number' && Number.isInteger(item.quantity);
  const costOk =
    item.unitCostMinor === null ||
    (typeof item.unitCostMinor === 'number' && Number.isInteger(item.unitCostMinor));
  const currencyOk = typeof item.currency === 'string';
  const productOk =
    item.productId === undefined ||
    item.productId === null ||
    typeof item.productId === 'string';
  return labelOk && quantityOk && costOk && currencyOk && productOk;
}

/**
 * Brouillon_Alimentation — ensemble révisable d'Article_Extrait avant validation en
 * Mouvement_Stock_IN (origine WhatsApp entrant ou mobile).
 *
 * Cloisonnement strict : `tenantId` ET `storeId` non nuls + index composite.
 */
@Entity('stock_feed_drafts')
@Index(['tenantId', 'storeId'])
export class StockFeedDraftEntity {
  /** Identifiant métier (UUID). */
  @PrimaryColumn('varchar')
  id: string;

  /** Tenant (== Boss_ID). Cloisonnement niveau 1. */
  @Column('varchar')
  tenantId: string;

  /** Boutique de rattachement. Cloisonnement niveau 2. */
  @Column('varchar')
  storeId: string;

  @Column('varchar')
  source: StockFeedDraftSource;

  /** Articles extraits. JSON typé `StockFeedDraftItem[]` (postgres : jsonb via migration). */
  @Column('simple-json')
  items: StockFeedDraftItem[];

  @CreateDateColumn()
  createdAt: Date;
}
