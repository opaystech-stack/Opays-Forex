import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../auth/user.entity';
import { CreditsModule } from '../credits/credits.module';
import { CustomerEntity } from '../customers/customer.entity';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockModule } from '../stock/stock.module';
import { StoreEntity } from '../stores/store.entity';
import { NotificationEntity } from './notification.entity';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { SaleCreatedListener } from './sale-created.listener';
import { LogWhatsAppProvider } from './whatsapp/log-whatsapp.provider';
import { WHATSAPP_PROVIDER } from './whatsapp/whatsapp-provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NotificationEntity,
      UserEntity,
      CustomerEntity,
      StoreEntity,
      SaleEntity,
      ProductEntity,
    ]),
    CreditsModule,
    StockModule,
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    SaleCreatedListener,
    { provide: WHATSAPP_PROVIDER, useClass: LogWhatsAppProvider },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
