import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from './customers/customers.module';
import { HealthModule } from './health/health.module';
import { ProductsModule } from './products/products.module';
import { SalesModule } from './sales/sales.module';
import { StockModule } from './stock/stock.module';

/**
 * Persistance Phase 1 : SQLite via sql.js (pur JS/WASM, sans compilation native ni Docker).
 * En production, basculer vers PostgreSQL (driver `postgres`) sans changer le code métier.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'sqljs',
      location: process.env.NODE_ENV === 'test' ? undefined : 'opaysbiz.dev.sqlite',
      autoSave: process.env.NODE_ENV !== 'test',
      autoLoadEntities: true,
      synchronize: true,
    }),
    HealthModule,
    ProductsModule,
    StockModule,
    CustomersModule,
    SalesModule,
  ],
})
export class AppModule {}
