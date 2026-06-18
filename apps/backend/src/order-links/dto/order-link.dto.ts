import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreateOrderLinkDto {
  @IsString()
  productId: string;
}

/** Soumission de commande par le client final via le formulaire web public. */
export class PublicOrderDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  customerName: string;

  @IsString()
  @MinLength(6)
  @MaxLength(40)
  customerPhone: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsInt()
  @Min(1)
  quantity: number;
}
