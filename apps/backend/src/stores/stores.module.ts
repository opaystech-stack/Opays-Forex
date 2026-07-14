import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StockModule } from '../stock/stock.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { StoreEntity } from './store.entity';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';
import { UserStoreAccessEntity } from './user-store-access.entity';
import { StoreScopeGuard } from './store-scope.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([StoreEntity, UserStoreAccessEntity]),
    StockModule,
    SubscriptionsModule,
  ],
  controllers: [StoresController],
  providers: [StoresService, StoreScopeGuard],
  exports: [StoresService, StoreScopeGuard],
})
export class StoresModule {}