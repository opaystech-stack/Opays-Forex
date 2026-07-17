import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { UserEntity } from '../auth/user.entity';
import { CustomersModule } from '../customers/customers.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { ProductsModule } from '../products/products.module';
import { SalesModule } from '../sales/sales.module';
import { StockModule } from '../stock/stock.module';
import { OipController } from './oip.controller';
import { OipWhatsAppController } from './oip-whatsapp.controller';
import { CopilotRuntimeController } from './copilot-runtime.controller';
import { ManifestService } from './manifest.service';
import { ExecutionService } from './execute.service';
import { TenantResolverService } from './tenant-resolver.service';
import { BizDataProvider } from './sdk/biz-data-provider';
import { OipSandboxService } from './oip-sandbox.service';
import { OipRuntimeService } from './oip-runtime.service';
import { WhatsAppClientService } from './whatsapp-client.service';
import { OipLlmRouterService } from './oip-llm-router.service';
import { OipConversationService } from './oip-conversation.service';
import { OipConversationMessageEntity } from './oip-conversation-message.entity';

/**
 * Module OIP v2 — integrateur NestJS (Phase 1 + Phase 2, ADR-012).
 *
 * Brique ajoutées en v2 :
 *  - `TenantResolverService` : résolution SERVEUR du tenantId depuis WhatsApp
 *    (anti-usurpation : jamais fourni par le payload client) ;
 *  - `BizDataProvider` : adaptateur de l'interface `OipDataProvider`
 *    (Clean Architecture) — chaque opération est cloisonnée par tenantId ;
 *  - `OipSandboxService` : runner isolated-vm (128 Mo / 2 s) pour
 *    l'exécution des compétences marchandes ;
 *  - `OipRuntimeService` : orchestrateur WhatsApp -> resolver -> sandbox ;
 *  - `OipLlmRouterService` (Phase 2) : routeur LLM hybride (DeepSeek ->
 *    OpenRouter -> Ollama) pour le routage sémantique des messages ;
 *  - `OipConversationService` (Phase 2) : historique SQLite/Postgres par
 *    marchand (from/tenantId) pour le slot-filling multi-tours ;
 *  - catalogue de Skills (`skills/catalog`) commun + spécifique par secteur.
 *
 * Réutilise les services métier EXISTANTS (Invoices/Stock/Customers/Products/
 * Sales) via leurs modules — aucune requête SQL en dur ici.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([TenantEntity, UserEntity, OipConversationMessageEntity]),
    InvoicesModule,
    StockModule,
    CustomersModule,
    ProductsModule,
    SalesModule,
  ],
  controllers: [OipController, OipWhatsAppController, CopilotRuntimeController],
  providers: [
    ManifestService,
    ExecutionService,
    TenantResolverService,
    BizDataProvider,
    OipSandboxService,
    OipRuntimeService,
    WhatsAppClientService,
    OipLlmRouterService,
    OipConversationService,
  ],
  exports: [
    ManifestService,
    ExecutionService,
    TenantResolverService,
    BizDataProvider,
    OipSandboxService,
    OipRuntimeService,
    OipLlmRouterService,
  ],
})
export class OipModule {}
