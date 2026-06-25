import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { UploadedFileLike } from '../ai/ai-provider';
import { CurrentUser } from '../common/auth/decorators';
import { AuthUser } from '../common/auth/roles.enum';
import { FeatureKey, FEATURE_LABELS } from '../subscriptions/domain/feature';
import { planIncludesFeature } from '../subscriptions/domain/plan';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { AiScope } from './ai-scope';
import { CloisonnementGuard, CurrentScope } from './cloisonnement.guard';
import { DocumentIngestionService } from './document-ingestion.service';
import { RagAskDto } from './dto/rag.dto';
import { RagQuotaService } from './rag-quota.service';
import { RagStructuredService } from './rag-structured.service';
import { RagVectorService } from './rag-vector.service';

/**
 * `RagController` — endpoints de la couche intelligence cloisonnée (design §A, §B, §E).
 *
 * Chaîne de gardes (CRITIQUE — cloisonnement #1 & gating « échec fermé ») :
 *   `JwtAuthGuard` (global) → `RolesGuard` (global) → `FeatureGuard` (global, applique
 *   `@RequiresFeature`) → `CloisonnementGuard` (contrôleur, résout et attache l'`AiScope`) → handler.
 *
 * Gating serveur (R8.6, R9.1, R9.2) appliqué INDÉPENDAMMENT de l'état d'affichage du mobile :
 *  - `POST /rag/documents`, `GET /rag/documents`, `GET /rag/usage` → `@RequiresFeature('rag_vectoriel')`.
 *  - `POST /rag/ask` : selon le type de requête, `rag_vectoriel` (documentaire) ou `ai_assistant`
 *    (métier). Comme le décorateur statique ne peut pas dépendre du corps, le gating de `ask` est
 *    vérifié côté serveur dans le handler (fail-closed) — un client qui présenterait la
 *    fonctionnalité comme « déverrouillée » est tout de même refusé.
 *
 * Toute donnée n'est accessible qu'après résolution de l'`AiScope` : les handlers reçoivent le
 * scope déjà cloisonné via `@CurrentScope()` et ne lisent jamais le `tenant_id`/`store_id` depuis
 * une entrée client.
 */
@Controller('rag')
@UseGuards(CloisonnementGuard)
export class RagController {
  constructor(
    private readonly ingestion: DocumentIngestionService,
    private readonly vector: RagVectorService,
    private readonly structured: RagStructuredService,
    private readonly quota: RagQuotaService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  /**
   * Import d'un Document_Entreprise vers le RAG_Vectoriel (R1, R2). Multipart : champ `file`.
   * La Boutique_Active provient du scope cloisonné (sélection persistée ou `?storeId=`).
   */
  @Post('documents')
  @RequiresFeature('rag_vectoriel')
  @UseInterceptors(FileInterceptor('file'))
  async ingestDocument(
    @CurrentUser() user: AuthUser,
    @CurrentScope() scope: AiScope,
    @UploadedFile() file?: UploadedFileLike,
  ) {
    if (!file) {
      throw new BadRequestException("Fichier 'file' requis pour l'import de document.");
    }
    const planCode = await this.subscriptions.getPlanCode(user.tenantId);
    return this.ingestion.ingest(scope, file, {
      source: 'RAG_IMPORT',
      planCode,
      actorId: user.sub,
      mimeType: (file as { mimetype?: string }).mimetype,
    });
  }

  /** Liste les Document_Entreprise interrogeables du périmètre cloisonné (R1.4). */
  @Get('documents')
  @RequiresFeature('rag_vectoriel')
  listDocuments(@CurrentScope() scope: AiScope) {
    return this.ingestion.listDocuments(scope);
  }

  /** Volume documentaire utilisé et Quota_RAG du plan courant (R2.5). */
  @Get('usage')
  @RequiresFeature('rag_vectoriel')
  async usage(@CurrentUser() user: AuthUser) {
    const planCode = await this.subscriptions.getPlanCode(user.tenantId);
    const decision = await this.quota.evaluate(user.tenantId, planCode, 0);
    return { usedBytes: decision.usedBytes, quotaBytes: decision.quotaBytes };
  }

  /**
   * Requete_IA documentaire (RAG_Vectoriel) ou métier (RAG_Structurel), cloisonnée par le scope.
   * Le gating dépend du type et est vérifié côté serveur (fail-closed, R9.1/R9.2).
   */
  @Post('ask')
  async ask(
    @CurrentUser() user: AuthUser,
    @CurrentScope() scope: AiScope,
    @Body() dto: RagAskDto,
  ) {
    const feature: FeatureKey =
      dto.type === 'document' ? 'rag_vectoriel' : 'ai_assistant';
    await this.assertFeature(user.tenantId, feature);

    if (dto.type === 'document') {
      return this.vector.ask(scope, dto.question);
    }
    return this.structured.ask(scope, dto.question, user.sub);
  }

  /**
   * Gating serveur d'une fonctionnalité, indépendant de l'affichage mobile (R8.6, R9.1, R9.2).
   * Refuse (403, mise à niveau requise) si le plan n'inclut pas la fonctionnalité — quel que soit
   * un éventuel indice « déverrouillé » fourni par le client.
   */
  private async assertFeature(
    tenantId: string,
    feature: FeatureKey,
  ): Promise<void> {
    const { plan, suspended } = await this.subscriptions.resolve(tenantId);
    if (suspended) {
      throw new ForbiddenException(
        'Compte suspendu. Contactez le support OpaysBiz pour réactiver votre abonnement.',
      );
    }
    if (!planIncludesFeature(plan, feature)) {
      throw new ForbiddenException(
        `Fonctionnalité « ${FEATURE_LABELS[feature]} » non incluse dans le plan ${plan.name}. ` +
          'Passez à un plan supérieur pour y accéder (mise à niveau requise).',
      );
    }
  }
}
