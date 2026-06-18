import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FetchWebhookSender } from './sender/fetch-webhook.sender';
import { MockWebhookSender } from './sender/mock-webhook.sender';
import { WEBHOOK_SENDER } from './sender/webhook-sender';
import { WebhookDeliveryEntity } from './webhook-delivery.entity';
import { WebhookSubscriptionEntity } from './webhook-subscription.entity';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([WebhookSubscriptionEntity, WebhookDeliveryEntity]),
  ],
  controllers: [WebhooksController],
  providers: [
    WebhooksService,
    MockWebhookSender,
    FetchWebhookSender,
    {
      provide: WEBHOOK_SENDER,
      // Mock déterministe en test/local ; émission HTTP réelle sinon.
      useFactory: (mock: MockWebhookSender, real: FetchWebhookSender) =>
        process.env.NODE_ENV === 'test' || process.env.WEBHOOK_SENDER_MODE === 'mock'
          ? mock
          : real,
      inject: [MockWebhookSender, FetchWebhookSender],
    },
  ],
  exports: [WebhooksService],
})
export class WebhooksModule {}
