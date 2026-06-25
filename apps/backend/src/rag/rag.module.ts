import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AiModule } from '../ai/ai.module';
import { EmployeeEntity } from '../employees/employee.entity';
import { StoreEntity } from '../stores/store.entity';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

import { ActiveStoreService } from './active-store.service';
import { AiAskController } from './ai-ask.controller';
import { AiScopeResolver } from './ai-scope.resolver';
import { AuditLogService } from './audit-log.service';
import { CloisonnementGuard } from './cloisonnement.guard';
import { DocumentIngestionService } from './document-ingestion.service';
import { DefaultPromptSanitizer } from './prompt-sanitizer';
import { RagController } from './rag.controller';
import { RagQuotaService } from './rag-quota.service';
import { RouteurSemantique } from './routeur-semantique.service';
import { TypeOrmRagSqlExecutor } from './rag-sql.executor';
import { RagStructuredService, RAG_SQL_EXECUTOR } from './rag-structured.service';
import { RagVectorService } from './rag-vector.service';
import {
  DefaultResponseLeakGuard,
  RESPONSE_LEAK_AUDIT_SINK,
} from './response-leak.guard';
import { SqlPlanValidator, SQL_PLAN_AUDIT_SINK } from './sql-plan.validator';

import { ActiveStoreSelectionEntity } from './entities/active-store-selection.entity';
import { AuditLogEntity } from './entities/audit-log.entity';
import { ConfirmationLinkEntity } from './entities/confirmation-link.entity';
import { DocumentEntity } from './entities/document.entity';
import { EmbeddingChunkEntity } from './entities/embedding-chunk.entity';
import { RagUsageEntity } from './entities/rag-usage.entity';
import { StockFeedDraftEntity } from './entities/stock-feed-draft.entity';
import { WhatsAppInboundMessageEntity } from './entities/whatsapp-inbound-message.entity';

/**
 * Module `rag` — couche intelligence (RAG vectoriel/structuré, cloisonnement, gating, audit).
 *
 * Tâche 6.8 — câblage DI consolidé (volontairement différé par les tâches précédentes) :
 *  - Persistance : toutes les entités de la tâche 1.1 + `ActiveStoreSelectionEntity` (6.6), plus
 *    `StoreEntity`/`EmployeeEntity` (réutilisées en lecture pour la résolution du scope).
 *  - Providers : resolver de scope, validateur SQL, quota, ingestion, recherche vectorielle, RAG
 *    structuré, Boutique_Active, audit, neutralisation de prompt, garde anti-fuite, exécuteur SQL.
 *  - Ports d'audit (jusqu'ici `@Optional()`) reliés à l'`AuditLogService` réel :
 *    `SQL_PLAN_AUDIT_SINK`, `RESPONSE_LEAK_AUDIT_SINK` et le puits du `AiScopeResolver`.
 *  - `RagController` expose les quatre endpoints gatés derrière le `CloisonnementGuard`.
 *
 * `AiModule` fournit les providers IA cloisonnés (`LLM_PROVIDER`, `VECTOR_STORE_PROVIDER`,
 * `STT_PROVIDER`, `TTS_PROVIDER`, `AI_PROVIDER`). `SubscriptionsModule` fournit le gating
 * (`SubscriptionsService`, `FeatureGuard`). Le `RagController` est enregistré dans `app.module.ts`
 * via l'import de `RagModule`.
 */
@Module({
  imports: [
    AiModule,
    SubscriptionsModule,
    TypeOrmModule.forFeature([
      DocumentEntity,
      EmbeddingChunkEntity,
      RagUsageEntity,
      StockFeedDraftEntity,
      ConfirmationLinkEntity,
      WhatsAppInboundMessageEntity,
      AuditLogEntity,
      ActiveStoreSelectionEntity,
      // Réutilisées en lecture seule pour la résolution du Cloisonnement.
      StoreEntity,
      EmployeeEntity,
    ]),
  ],
  controllers: [RagController, AiAskController],
  providers: [
    // Logique pure / domaine (instanciables aussi en test).
    SqlPlanValidator,
    RagQuotaService,
    AuditLogService,
    DefaultPromptSanitizer,
    DefaultResponseLeakGuard,
    // Services en ligne.
    DocumentIngestionService,
    RagVectorService,
    RagStructuredService,
    // Routeur_Semantique : décide seul de la source RAG (R12), exposé via POST /ai/ask.
    RouteurSemantique,
    ActiveStoreService,
    // Garde transversale de cloisonnement.
    CloisonnementGuard,
    // Exécuteur SQL paramétré du RAG_Structurel (token DI).
    TypeOrmRagSqlExecutor,
    { provide: RAG_SQL_EXECUTOR, useExisting: TypeOrmRagSqlExecutor },
    // Ports d'audit reliés à l'AuditLogService réel (deviennent « live »).
    { provide: SQL_PLAN_AUDIT_SINK, useExisting: AuditLogService },
    { provide: RESPONSE_LEAK_AUDIT_SINK, useExisting: AuditLogService },
    // Le resolver de scope reçoit l'AuditLogService comme puits d'audit (R5.3/R5.4/R5.5).
    // Adaptateur : le port `AiScopeAuditSink.append` renvoie `void`, l'audit best-effort.
    {
      provide: AiScopeResolver,
      useFactory: (audit: AuditLogService) =>
        new AiScopeResolver({
          append: (event) => {
            audit.append(event).catch(() => undefined);
          },
        }),
      inject: [AuditLogService],
    },
  ],
  exports: [
    TypeOrmModule,
    AiModule,
    ActiveStoreService,
    AuditLogService,
    DocumentIngestionService,
    AiScopeResolver,
    // Réutilisée par d'autres modules métier (ex. `expenses`) pour la lecture cloisonnée.
    CloisonnementGuard,
  ],
})
export class RagModule {}
