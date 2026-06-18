import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { ProductEntity } from '../products/product.entity';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { OrderLinkEntity } from './order-link.entity';
import { OrderLinksController, PublicOrdersController } from './order-links.controller';
import { OrderLinksService } from './order-links.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrderLinkEntity, ProductEntity, TenantEntity]),
    WhatsAppModule,
  ],
  controllers: [OrderLinksController, PublicOrdersController],
  providers: [OrderLinksService],
  exports: [OrderLinksService],
})
export class OrderLinksModule {}
