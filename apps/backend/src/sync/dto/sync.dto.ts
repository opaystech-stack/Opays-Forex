import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { SyncEntity } from '../domain/policy';

export class SyncChangeDto {
  @IsIn(['product', 'customer', 'sale', 'stock_movement', 'expense'])
  entity: SyncEntity;

  @IsString()
  id: string;

  /** Horodatage de la dernière modification locale (ISO 8601). */
  @IsString()
  updatedAt: string;

  @IsObject()
  data: Record<string, any>;
}

export class SyncPushDto {
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => SyncChangeDto)
  changes: SyncChangeDto[];
}

export class SyncPullQueryDto {
  @IsOptional()
  @IsString()
  since?: string;
}
