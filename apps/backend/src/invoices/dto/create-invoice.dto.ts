import { IsString } from 'class-validator';

export class CreateInvoiceDto {
  @IsString()
  saleId: string;
}
