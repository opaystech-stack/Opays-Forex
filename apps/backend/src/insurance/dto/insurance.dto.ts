import { IsInt, IsString, Min } from 'class-validator';

export class QuoteDto {
  @IsString()
  productCode: string;

  @IsInt()
  @Min(1)
  insuredAmountMinor: number;

  @IsInt()
  @Min(1)
  termDays: number;
}

export class SubscribeDto {
  @IsString()
  productCode: string;

  @IsInt()
  @Min(1)
  insuredAmountMinor: number;

  @IsInt()
  @Min(1)
  termDays: number;
}
