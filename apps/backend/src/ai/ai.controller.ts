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
import { TenantId } from '../common/auth/decorators';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { AI_PROVIDER, AiProvider, UploadedFileLike } from './ai-provider';
import { AssistantAskDto, VoiceSaleDto } from './dto/assistant.dto';

@Controller('ai')
@RequiresFeature('ai_assistant')
export class AiController {
  constructor(@Inject(AI_PROVIDER) private readonly ai: AiProvider) {}

  /** Upload d'une image de facture → extraction structurée (OCR). */
  @Post('ocr/invoice')
  @UseInterceptors(FileInterceptor('file'))
  ocrInvoice(@UploadedFile() file?: UploadedFileLike) {
    if (!file) {
      throw new BadRequestException("Fichier 'file' requis");
    }
    return this.ai.ocrInvoice(file);
  }

  /** Upload d'un audio (ou texte) → brouillon de vente extrait (à confirmer côté client). */
  @Post('voice/sale')
  @UseInterceptors(FileInterceptor('file'))
  voiceSale(@Body() dto: VoiceSaleDto, @UploadedFile() file?: UploadedFileLike) {
    return this.ai.transcribeAndParse({ file, text: dto?.text });
  }

  /** Question à l'assistant (réponse calculée sur les données du tenant). */
  @Post('assistant/ask')
  assistantAsk(@TenantId() tenantId: string, @Body() dto: AssistantAskDto) {
    return this.ai.assistantAsk(tenantId, dto.question);
  }
}
