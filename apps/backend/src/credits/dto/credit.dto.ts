import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/domain/money';

export class CreateCreditDto {
  @IsString()
  customerId: string;

  @IsOptional()
  @IsString()
  saleId?: string;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  currency?: string;

  @IsInt()
  @Min(1)
  principalMinor: number;

  /** Échéance (YYYY-MM-DD). */
  @IsISO8601()
  dueDate: string;
}

export class AddPaymentDto {
  @IsInt()
  @Min(1)
  amountMinor: number;

  @IsOptional()
  @IsString()
  method?: string;
}
