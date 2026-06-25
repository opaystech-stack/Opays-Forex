import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/**
 * Résolution d'un Article_Extrait d'un Brouillon_Alimentation avant confirmation (R14.4, R14.6).
 *
 * Le flux WhatsApp entrant construit des Article_Extrait avec `productId: null` (aucun
 * rapprochement au Catalogue côté serveur). Pour rendre la confirmation utilisable de bout en
 * bout, le Commercant autorisé peut joindre une résolution rattachant chaque article à un produit
 * existant (`productId`) et précisant son coût d'achat unitaire (`unitCostMinor` en `Money`,
 * entier d'unités mineures ≥ 0 — jamais flottant ni négatif, R18.3).
 *
 * Cible de l'article : par `index` (position dans `items`) en priorité, sinon par `label`.
 */
export class StockFeedItemResolutionDto {
  /** Index de l'Article_Extrait dans le Brouillon_Alimentation (prioritaire sur `label`). */
  @IsOptional()
  @IsInt()
  @Min(0)
  index?: number;

  /** Libellé de l'Article_Extrait (utilisé si `index` est absent). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;

  /** Produit du Catalogue rattaché à l'Article_Extrait (rapprochement). */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  productId?: string;

  /**
   * Coût d'achat unitaire en `Money` (entier d'unités mineures, ≥ 0). La validation
   * class-validator garantit un entier non négatif : jamais flottant ni négatif (R14.6, R18.3).
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  unitCostMinor?: number;
}

/**
 * Corps OPTIONNEL de `POST /stock-feed/confirm/:token` : liste de résolutions appliquées aux
 * Article_Extrait du Brouillon_Alimentation AVANT le commit atomique à usage unique.
 *
 * Le corps entier est facultatif : un Brouillon_Alimentation déjà entièrement résolu (par exemple
 * issu du mobile, `productId` + `unitCostMinor` déjà renseignés) se confirme sans payload.
 */
export class ConfirmStockFeedDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockFeedItemResolutionDto)
  resolutions?: StockFeedItemResolutionDto[];
}
