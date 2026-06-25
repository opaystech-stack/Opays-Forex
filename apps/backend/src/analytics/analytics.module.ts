import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExpenseEntity } from '../expenses/expense.entity';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockModule } from '../stock/stock.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { ProfitabilityService } from './profitability.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SaleEntity, ProductEntity, ExpenseEntity]),
    StockModule,
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, ProfitabilityService],
  exports: [AnalyticsService, ProfitabilityService],
})
export class AnalyticsModule {}
