import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomerEntity } from '../customers/customer.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockModule } from '../stock/stock.module';
import { AgentConfigEntity } from './agent-config.entity';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AgentConfigEntity, ProductEntity, SaleEntity, CustomerEntity]),
    StockModule,
    NotificationsModule,
  ],
  controllers: [AgentsController],
  providers: [AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}
