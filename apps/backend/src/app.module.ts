import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import helmet from 'helmet';
import { AnalyticsModule } from './analytics/analytics.module';
import { AgentsModule } from './agents/agents.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { AuthModule } from './auth/auth.module';
import { AiModule } from './ai/ai.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { CreditsModule } from './credits/credits.module';
import { CreditScoringModule } from './credit-scoring/credit-scoring.module';
import { CustomersModule } from './customers/customers.module';
import { EmployeesModule } from './employees/employees.module';
import { ExpensesModule } from './expenses/expenses.module';
import { HealthModule } from './health/health.module';
import { InsuranceModule } from './insurance/insurance.module';
import { InvoicesModule } from './invoices/invoices.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrderLinksModule } from './order-links/order-links.module';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { ProductsModule } from './products/products.module';
import { RagModule } from './rag/rag.module';
import { ReferenceModule } from './reference/reference.module';
import { SalesModule } from './sales/sales.module';
import { StockModule } from './stock/stock.module';
import { StoresModule } from './stores/stores.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { FeatureGuard } from './subscriptions/feature.guard';
import { SyncModule } from './sync/sync.module';
import { TransfersModule } from './transfers/transfers.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';

/**
 * Persistance : SQLite via sql.js (pur JS/WASM, sans compilation native ni Docker) en
 * dev/test ; PostgreSQL en production (DB_TYPE=postgres) sans changer le code métier.
 *
 * Sécurité : JwtAuthGuard global (routes ouvertes via @Public()), puis RolesGuard (@Roles()),
 * puis FeatureGuard (@RequiresFeature()).
 */
function buildTypeOrmOptions(): TypeOrmModuleOptions {
  if (process.env.DB_TYPE === 'postgres') {
    return {
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'opaysbiz',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_DATABASE ?? 'opaysbiz',
      autoLoadEntities: true,
      // En production, préférer des migrations versionnées (DB_SYNCHRONIZE=false).
      synchronize: process.env.DB_SYNCHRONIZE === 'true',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    };
  }
  return {
    type: 'sqljs',
    location: process.env.NODE_ENV === 'test' ? undefined : 'opaysbiz.dev.sqlite',
    autoSave: process.env.NODE_ENV !== 'test',
    autoLoadEntities: true,
    synchronize: true,
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        // Limite élevée en test pour ne pas perturber les suites e2e ; 120 req/min en prod.
        limit: process.env.NODE_ENV === 'test' ? 100000 : 120,
      },
    ]),
    TypeOrmModule.forRoot(buildTypeOrmOptions()),
    AuthModule,
    HealthModule,
    ProductsModule,
    StockModule,
    CustomersModule,
    SalesModule,
    InvoicesModule,
    SyncModule,
    StoresModule,
    TransfersModule,
    EmployeesModule,
    CreditsModule,
    CreditScoringModule,
    InsuranceModule,
    ReferenceModule,
    NotificationsModule,
    AiModule,
    AnalyticsModule,
    AgentsModule,
    MarketplaceModule,
    WhatsAppModule,
    OrderLinksModule,
    ApiKeysModule,
    WebhooksModule,
    SubscriptionsModule,
    PlatformAdminModule,
    RagModule,
    ExpensesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: FeatureGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // En-têtes de sécurité HTTP (actifs aussi en test). CSP désactivée pour une API JSON.
    consumer.apply(helmet({ contentSecurityPolicy: false })).forRoutes('*');
  }
}
