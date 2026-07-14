import { IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { EXPENSE_CURRENCIES, type ExpenseCategory } from '../domain/expense-category';

export class CreateExpenseDto {
  @IsString()
  storeId: string;

  @IsInt()
  amountMinor: number;

  @IsIn(EXPENSE_CURRENCIES as unknown as string[])
  currency: string;

  @IsString()
  category: ExpenseCategory;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;
}
