import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { UserEntity } from '../auth/user.entity';
import { StoreEntity } from '../stores/store.entity';
import { FeatureGuard } from './feature.guard';
import { SubscriptionEntity } from './subscription.entity';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SubscriptionEntity, TenantEntity, StoreEntity, UserEntity]),
  ],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, FeatureGuard],
  exports: [SubscriptionsService, FeatureGuard],
})
export class SubscriptionsModule {}
