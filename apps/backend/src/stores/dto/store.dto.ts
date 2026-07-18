import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateStoreDto {
  @IsString()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  /** Latitude WGS84 (décimale). Détectée via le navigateur ou saisie manuellement. */
  @IsOptional()
  @IsNumber()
  latitude?: number;

  /** Longitude WGS84 (décimale). Détectée via le navigateur ou saisie manuellement. */
  @IsOptional()
  @IsNumber()
  longitude?: number;
}

export class UpdateStoreDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsOptional()
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @IsNumber()
  longitude?: number;
}
