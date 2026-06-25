import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SaleEntity } from '../sales/sale.entity';
import { AiController } from './ai.controller';
import { AI_PROVIDER } from './ai-provider';
import { HttpAiProvider } from './http-ai.provider';
import { MockAiProvider } from './mock-ai.provider';
import {
  LLM_PROVIDER,
  STT_PROVIDER,
  TTS_PROVIDER,
  VECTOR_STORE_PROVIDER,
} from './intelligence-providers';
import {
  HttpLlmProvider,
  HttpSttProvider,
  HttpTtsProvider,
  HttpVectorStoreProvider,
} from './http-intelligence.providers';
import {
  MockLlmProvider,
  MockSttProvider,
  MockTtsProvider,
  MockVectorStoreProvider,
} from './mock-intelligence.providers';

/**
 * Choix mock vs HTTP : mock en test/local (NODE_ENV=test ou AI_SERVICE_URL non défini), relais
 * HTTP vers le microservice Python sinon. Aligné sur la fabrique de l'`AI_PROVIDER` existant.
 */
function useMockProvider(): boolean {
  return process.env.NODE_ENV === 'test' || !process.env.AI_SERVICE_URL;
}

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
        useMockProvider() ? mock : http,
      inject: [MockAiProvider, HttpAiProvider],
    },
    // --- Couche intelligence : LLM, Magasin_Vectoriel, STT, TTS (token DI + HTTP + mock) ---
    MockLlmProvider,
    HttpLlmProvider,
    {
      provide: LLM_PROVIDER,
      useFactory: (mock: MockLlmProvider, http: HttpLlmProvider) =>
        useMockProvider() ? mock : http,
      inject: [MockLlmProvider, HttpLlmProvider],
    },
    MockVectorStoreProvider,
    HttpVectorStoreProvider,
    {
      provide: VECTOR_STORE_PROVIDER,
      useFactory: (mock: MockVectorStoreProvider, http: HttpVectorStoreProvider) =>
        useMockProvider() ? mock : http,
      inject: [MockVectorStoreProvider, HttpVectorStoreProvider],
    },
    MockSttProvider,
    HttpSttProvider,
    {
      provide: STT_PROVIDER,
      useFactory: (mock: MockSttProvider, http: HttpSttProvider) =>
        useMockProvider() ? mock : http,
      inject: [MockSttProvider, HttpSttProvider],
    },
    MockTtsProvider,
    HttpTtsProvider,
    {
      provide: TTS_PROVIDER,
      useFactory: (mock: MockTtsProvider, http: HttpTtsProvider) =>
        useMockProvider() ? mock : http,
      inject: [MockTtsProvider, HttpTtsProvider],
    },
  ],
  exports: [AI_PROVIDER, LLM_PROVIDER, VECTOR_STORE_PROVIDER, STT_PROVIDER, TTS_PROVIDER],
})
export class AiModule {}
