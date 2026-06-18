import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { TenantEntity } from '../auth/tenant.entity';
import { CreditEntity } from '../credits/credit.entity';
import { SaleEntity } from '../sales/sale.entity';
import { CreditScoringController } from './credit-scoring.controller';
import { CreditScoringService } from './credit-scoring.service';
import { LoanApplicationEntity } from './loan-application.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([LoanApplicationEntity, SaleEntity, CreditEntity, TenantEntity]),
    AiModule,
  ],
  controllers: [CreditScoringController],
  providers: [CreditScoringService],
  exports: [CreditScoringService],
})
export class CreditScoringModule {}
