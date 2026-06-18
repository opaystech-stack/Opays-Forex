import { IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { MovementType } from '../domain/valuation';

export class CreateMovementDto {
  @IsString()
  productId: string;

  @IsOptional()
  @IsString()
  storeId?: string;

  @IsIn(['IN', 'OUT', 'ADJUSTMENT'])
  type: MovementType;

  /** Pour IN/OUT : entier > 0. Pour ADJUSTMENT : entier non nul (signé). */
  @IsInt()
  quantity: number;

  @IsOptional()
  @IsInt()
  unitCostMinor?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
