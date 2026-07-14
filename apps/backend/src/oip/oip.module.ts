import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { CustomersModule } from '../customers/customers.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { StockModule } from '../stock/stock.module';
import { OipController } from './oip.controller';
import { ManifestService } from './manifest.service';
import { ExecutionService } from './execute.service';

/**
 * Module OIP — branchement sémantique ADR-012.
 *
 * Expose `GET /api/oip/manifest` (découverte) et `POST /api/oip/execute` (dispatcher).
 * Importe les modules métier ciblés par le routeur d'exécution (Invoices/Stock/Customers)
 * pour réutiliser leurs services existants — aucune logique métier dupliquée ici.
 * `TenantEntity` est importé pour le cloisonnement niveau 1 (vérification `actorId`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([TenantEntity]), InvoicesModule, StockModule, CustomersModule],
  controllers: [OipController],
  providers: [ManifestService, ExecutionService],
  exports: [ManifestService, ExecutionService],
})
export class OipModule {}
