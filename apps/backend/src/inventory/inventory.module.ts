import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeoService } from '../geo/geo.service';
import { ProductEntity } from '../products/product.entity';
import { StoreEntity } from '../stores/store.entity';
import { StockMovementEntity } from '../stock/stock-movement.entity';
import { InventoryController } from './inventory.controller';

/**
 * InventoryModule — expose la recherche d'inventaire géolocalisée
 * (`POST /api/inventory/search-nearby`) en mode service-to-service (OIP_API_KEY).
 *
 * Ne dépend d'aucun guard JWT/Roles/Feature : la route est `@Public()` + protégée
 * par `OipApiKeyGuard` (cf. inventory.controller.ts). `GeoService` (haversine JS
 * pur) est fourni ici pour rester isolé du domaine stock/ventes.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ProductEntity, StoreEntity, StockMovementEntity]),
  ],
  controllers: [InventoryController],
  providers: [GeoService],
  exports: [GeoService],
})
export class InventoryModule {}
