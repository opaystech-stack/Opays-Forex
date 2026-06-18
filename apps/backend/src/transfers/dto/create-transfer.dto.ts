import { IsInt, IsString, Min } from 'class-validator';

export class CreateTransferDto {
  @IsString()
  productId: string;

  @IsString()
  fromStoreId: string;

  @IsString()
  toStoreId: string;

  @IsInt()
  @Min(1)
  quantity: number;
}
