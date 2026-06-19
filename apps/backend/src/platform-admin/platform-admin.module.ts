import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { UserEntity } from '../auth/user.entity';
import { StoreEntity } from '../stores/store.entity';
import { SubscriptionEntity } from '../subscriptions/subscription.entity';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TenantEntity, UserEntity, StoreEntity, SubscriptionEntity]),
    SubscriptionsModule,
  ],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminService],
})
export class PlatformAdminModule {}
