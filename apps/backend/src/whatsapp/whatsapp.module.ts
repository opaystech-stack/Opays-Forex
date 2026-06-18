import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductEntity } from '../products/product.entity';
import { SalesModule } from '../sales/sales.module';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppFunnelService } from './whatsapp-funnel.service';
import { WhatsAppOrderEntity } from './whatsapp-order.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([WhatsAppOrderEntity, ProductEntity]),
    SalesModule,
    NotificationsModule,
  ],
  controllers: [WhatsAppController],
  providers: [WhatsAppFunnelService],
  exports: [WhatsAppFunnelService],
})
export class WhatsAppModule {}
