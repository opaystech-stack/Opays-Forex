import { IsIn } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/domain/money';

export class FxQueryDto {
  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  from: string;

  @IsIn(SUPPORTED_CURRENCIES as unknown as string[])
  to: string;
}
