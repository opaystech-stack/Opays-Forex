import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/domain/money';

export class CreateProductDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsInt()
  @Min(0)
  sellingPriceMinor: number;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;

  @IsOptional()
  @IsIn(['GROS', 'DETAIL', 'MIXTE'])
  sellingMode?: 'GROS' | 'DETAIL' | 'MIXTE';

  @IsOptional()
  @IsString()
  @MaxLength(50)
  wholesaleUnit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  retailUnit?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  conversionFactor?: number;
}
