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
import { ManifestService } from './manifest.service';
import { ExecutionService } from './execute.service';
import { TenantResolverService } from './tenant-resolver.service';
import { BizDataProvider } from './sdk/biz-data-provider';
import { OipSandboxService } from './oip-sandbox.service';
import { OipRuntimeService } from './oip-runtime.service';
import { WhatsAppClientService } from './whatsapp-client.service';

/**
 * Module OIP v2 — integrateur NestJS (Phase 1, ADR-012).
 *
 * Brique ajoutées en v2 :
 *  - `TenantResolverService` : résolution SERVEUR du tenantId depuis WhatsApp
 *    (anti-usurpation : jamais fourni par le payload client) ;
 *  - `BizDataProvider` : adaptateur de l'interface `OipDataProvider`
 *    (Clean Architecture) — chaque opération est cloisonnée par tenantId ;
 *  - `OipSandboxService` : runner isolated-vm (128 Mo / 2 s) pour
 *    l'exécution des compétences marchandes ;
 *  - `OipRuntimeService` : orchestrateur WhatsApp -> resolver -> sandbox ;
 *  - catalogue de Skills (`skills/catalog`) commun + spécifique par secteur.
 *
 * Réutilise les services métier EXISTANTS (Invoices/Stock/Customers/Products/
 * Sales) via leurs modules — aucune requête SQL en dur ici.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([TenantEntity, UserEntity]),
    InvoicesModule,
    StockModule,
    CustomersModule,
    ProductsModule,
    SalesModule,
  ],
  controllers: [OipController, OipWhatsAppController],
  providers: [
    ManifestService,
    ExecutionService,
    TenantResolverService,
    BizDataProvider,
    OipSandboxService,
    OipRuntimeService,
    WhatsAppClientService,
  ],
  exports: [
    ManifestService,
    ExecutionService,
    TenantResolverService,
    BizDataProvider,
    OipSandboxService,
    OipRuntimeService,
  ],
})
export class OipModule {}
