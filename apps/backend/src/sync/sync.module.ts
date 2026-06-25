import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomerEntity } from '../customers/customer.entity';
import { ExpensesModule } from '../expenses/expenses.module';
import { ProductEntity } from '../products/product.entity';
import { SaleLineEntity } from '../sales/sale-line.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockMovementEntity } from '../stock/stock-movement.entity';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProductEntity,
      CustomerEntity,
      SaleEntity,
      SaleLineEntity,
      StockMovementEntity,
    ]),
    ExpensesModule,
  ],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
