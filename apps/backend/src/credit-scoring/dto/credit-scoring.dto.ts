import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/domain/money';

export class CreateLoanApplicationDto {
  @IsInt()
  @Min(1)
  requestedAmountMinor: number;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  currency?: string;
}
