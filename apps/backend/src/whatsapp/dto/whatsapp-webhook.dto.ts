import { Type } from 'class-transformer';
import {
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

/**
 * Référence média de l'image entrante (forme normalisée par l'abstraction `WhatsAppProvider`).
 * Au moins l'une des deux références (`url` ou `mediaId`) doit être exploitable par le
 * téléchargeur ; la validation de présence effective est faite côté service (fail-closed).
 */
export class InboundMediaDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  mediaId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  mimeType: string;
}

/**
 * Charge normalisée d'un webhook WhatsApp entrant portant une image (R13).
 *
 * Validation stricte (class-validator) : tous les champs consommés sont typés et bornés. La
 * signature HMAC du corps brut est vérifiée séparément, AVANT tout traitement (R13.1).
 */
export class WhatsAppWebhookDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  messageId: string;

  /** Numéro de l'expéditeur (identification Tenant + Boutique_Active, R13.4). */
  @IsString()
  @MinLength(6)
  @MaxLength(40)
  from: string;

  @IsObject()
  @ValidateNested()
  @Type(() => InboundMediaDto)
  image: InboundMediaDto;
}
