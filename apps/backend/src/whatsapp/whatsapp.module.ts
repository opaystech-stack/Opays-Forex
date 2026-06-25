import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AiModule } from '../ai/ai.module';
import { UserEntity } from '../auth/user.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { LogWhatsAppProvider } from '../notifications/whatsapp/log-whatsapp.provider';
import { WHATSAPP_PROVIDER } from '../notifications/whatsapp/whatsapp-provider';
import { ProductEntity } from '../products/product.entity';
import { RagModule } from '../rag/rag.module';
import { SalesModule } from '../sales/sales.module';
import { StockModule } from '../stock/stock.module';

import { InboundMediaService } from './inbound-media.service';
import { StockFeedConfirmationService } from './stock-feed-confirmation.service';
import { StockFeedController } from './stock-feed.controller';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppFunnelService } from './whatsapp-funnel.service';
import {
  WhatsAppInboundService,
  WHATSAPP_WEBHOOK_SECRET,
} from './whatsapp-inbound.service';
import {
  HttpWhatsAppMediaDownloader,
  WHATSAPP_MEDIA_DOWNLOADER,
} from './whatsapp-media.downloader';
import { WhatsAppOrderEntity } from './whatsapp-order.entity';

/**
 * Module `whatsapp` (étendu) — tunnel de commande + webhook entrant (R13/R14).
 *
 * Réutilisations imposées (jamais recréées) :
 *  - `RagModule` fournit `AuditLogService` et, via son ré-export `TypeOrmModule`, les dépôts des
 *    entités de la couche intelligence (`StockFeedDraftEntity`, `ConfirmationLinkEntity`,
 *    `WhatsAppInboundMessageEntity`, `ActiveStoreSelectionEntity`, `StoreEntity`, `EmployeeEntity`).
 *  - `StockModule` fournit `StockService` (Mouvement_Stock_IN, type `IN`, `unitCostMinor`).
 *  - `AiModule` fournit l'`AI_PROVIDER` (`OcrProvider`/`ocrInvoice`).
 *  - `WhatsAppProvider` (proto `log`) pour la réponse WhatsApp automatique.
 *
 * Le secret de signature (`WHATSAPP_WEBHOOK_SECRET`) et le téléchargeur de médias sont injectés
 * par token DI pour rester testables et configurables par environnement (fail-closed sans secret).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([WhatsAppOrderEntity, ProductEntity, UserEntity]),
    SalesModule,
    NotificationsModule,
    StockModule,
    AiModule,
    RagModule,
  ],
  controllers: [WhatsAppController, StockFeedController],
  providers: [
    WhatsAppFunnelService,
    InboundMediaService,
    StockFeedConfirmationService,
    WhatsAppInboundService,
    HttpWhatsAppMediaDownloader,
    { provide: WHATSAPP_MEDIA_DOWNLOADER, useExisting: HttpWhatsAppMediaDownloader },
    { provide: WHATSAPP_PROVIDER, useClass: LogWhatsAppProvider },
    {
      provide: WHATSAPP_WEBHOOK_SECRET,
      useFactory: () => process.env.WHATSAPP_WEBHOOK_SECRET ?? '',
    },
  ],
  exports: [WhatsAppFunnelService],
})
export class WhatsAppModule {}
