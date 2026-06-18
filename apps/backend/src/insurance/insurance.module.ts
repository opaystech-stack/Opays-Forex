import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreditScoringModule } from '../credit-scoring/credit-scoring.module';
import { InsuranceController } from './insurance.controller';
import { InsuranceProductEntity } from './insurance-product.entity';
import { InsurancePolicyEntity } from './insurance-policy.entity';
import { InsuranceService } from './insurance.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([InsuranceProductEntity, InsurancePolicyEntity]),
    CreditScoringModule,
  ],
  controllers: [InsuranceController],
  providers: [InsuranceService],
  exports: [InsuranceService],
})
export class InsuranceModule {}
