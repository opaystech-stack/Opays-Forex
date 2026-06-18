import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/domain/money';

export class CreateListingDto {
  @IsString()
  @MaxLength(200)
  productName: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsInt()
  @Min(0)
  unitPriceMinor: number;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  minQuantity?: number;
}

export class PlaceOrderDto {
  @IsString()
  listingId: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class UpdateOrderStatusDto {
  @IsIn(['ACCEPTED', 'SHIPPED', 'CANCELLED'])
  status: 'ACCEPTED' | 'SHIPPED' | 'CANCELLED';
}
