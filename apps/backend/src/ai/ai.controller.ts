import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { AI_PROVIDER, AiProvider, UploadedFileLike } from './ai-provider';
import { AssistantAskDto, VoiceSaleDto } from './dto/assistant.dto';

/**
 * `AiController` — endpoints IA (assistant, OCR, vocal).
 *
 * Contrôle d'accès Role ET Abonnement appliqué côté serveur, indépendamment de l'UI (R10.6) :
 *  - Abonnement : `@RequiresFeature('ai_assistant')` au niveau de la classe (FeatureGuard global).
 *  - Role : `@Roles(...)` par endpoint (RolesGuard global). L'assistant est refusé (403) au
 *    Magasinier (tableau de bord logistique sans assistant, R7.1/R7.2) ; l'OCR de facture reste
 *    accessible au Magasinier car il alimente le stock (R7.3) en plus des reçus de dépense (R3).
 *
 * Chaîne de gardes : `JwtAuthGuard` → `RolesGuard` (`@Roles`) → `FeatureGuard` (`@RequiresFeature`).
 * Les deux conditions doivent être satisfaites : l'accès est autorisé SSI le Role ET l'Abonnement
 * le permettent, sinon 403 — quel que soit l'état d'affichage de l'App_Mobile.
 */
@Controller('ai')
@RequiresFeature('ai_assistant')
export class AiController {
  constructor(@Inject(AI_PROVIDER) private readonly ai: AiProvider) {}

  /**
   * Upload d'une image de facture → extraction structurée (OCR).
   * Accessible aux rôles qui alimentent le stock (Magasinier, R7.3) et qui saisissent des reçus
   * de dépense (Caissier/Commercial/Comptable, R3), en plus de l'encadrement.
   */
  @Post('ocr/invoice')
  @Roles(
    Role.SUPER_ADMIN,
    Role.PROPRIETAIRE,
    Role.GESTIONNAIRE,
    Role.COMPTABLE,
    Role.CAISSIER,
    Role.COMMERCIAL,
    Role.MAGASINIER,
  )
  @UseInterceptors(FileInterceptor('file'))
  ocrInvoice(@UploadedFile() file?: UploadedFileLike) {
    if (!file) {
      throw new BadRequestException("Fichier 'file' requis");
    }
    return this.ai.ocrInvoice(file);
  }

  /**
   * Upload d'un audio (ou texte) → brouillon de vente extrait (à confirmer côté client).
   * Réservé aux rôles autorisés à vendre (R6) ; refusé (403) sinon.
   */
  @Post('voice/sale')
  @Roles(
    Role.SUPER_ADMIN,
    Role.PROPRIETAIRE,
    Role.GESTIONNAIRE,
    Role.CAISSIER,
    Role.COMMERCIAL,
  )
  @UseInterceptors(FileInterceptor('file'))
  voiceSale(@Body() dto: VoiceSaleDto, @UploadedFile() file?: UploadedFileLike) {
    return this.ai.transcribeAndParse({ file, text: dto?.text });
  }

  /**
   * Question à l'assistant (réponse calculée sur les données du tenant).
   * Refusé (403) au Magasinier dont le tableau de bord logistique exclut l'assistant (R7.1/R7.2).
   */
  @Post('assistant/ask')
  @Roles(
    Role.SUPER_ADMIN,
    Role.PROPRIETAIRE,
    Role.GESTIONNAIRE,
    Role.COMPTABLE,
    Role.CAISSIER,
    Role.COMMERCIAL,
  )
  assistantAsk(@TenantId() tenantId: string, @Body() dto: AssistantAskDto) {
    return this.ai.assistantAsk(tenantId, dto.question);
  }
}
