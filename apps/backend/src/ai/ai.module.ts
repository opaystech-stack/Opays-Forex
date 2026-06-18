import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaleEntity } from '../sales/sale.entity';
import { AiController } from './ai.controller';
import { AI_PROVIDER } from './ai-provider';
import { HttpAiProvider } from './http-ai.provider';
import { MockAiProvider } from './mock-ai.provider';

@Module({
  imports: [TypeOrmModule.forFeature([SaleEntity])],
  controllers: [AiController],
  providers: [
    MockAiProvider,
    HttpAiProvider,
    {
      provide: AI_PROVIDER,
      // Mock en test/local ; relais HTTP vers le microservice Python si AI_SERVICE_URL est défini.
      useFactory: (mock: MockAiProvider, http: HttpAiProvider) =>
        process.env.NODE_ENV === 'test' || !process.env.AI_SERVICE_URL ? mock : http,
      inject: [MockAiProvider, HttpAiProvider],
    },
  ],
  exports: [AI_PROVIDER],
})
export class AiModule {}
