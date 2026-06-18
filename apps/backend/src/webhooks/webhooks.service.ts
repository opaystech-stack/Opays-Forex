import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CreateWebhookDto } from './dto/webhook.dto';
import { WebhookDeliveryEntity } from './webhook-delivery.entity';
import { WebhookSubscriptionEntity } from './webhook-subscription.entity';
import { WEBHOOK_SENDER, WebhookSender } from './sender/webhook-sender';

interface SaleCreatedEvent {
  tenantId: string;
  saleId: string;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @InjectRepository(WebhookSubscriptionEntity)
    private readonly subs: Repository<WebhookSubscriptionEntity>,
    @InjectRepository(WebhookDeliveryEntity)
    private readonly deliveries: Repository<WebhookDeliveryEntity>,
    @Inject(WEBHOOK_SENDER)
    private readonly sender: WebhookSender,
  ) {}

  subscribe(tenantId: string, dto: CreateWebhookDto): Promise<WebhookSubscriptionEntity> {
    return this.subs.save(
      this.subs.create({
        id: randomUUID(),
        tenantId,
        url: dto.url,
        events: dto.events,
        active: true,
      }),
    );
  }

  list(tenantId: string): Promise<WebhookSubscriptionEntity[]> {
    return this.subs.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async toggle(tenantId: string, id: string, active: boolean): Promise<WebhookSubscriptionEntity> {
    const sub = await this.subs.findOne({ where: { id, tenantId } });
    if (!sub) {
      throw new NotFoundException(`Abonnement webhook introuvable: ${id}`);
    }
    sub.active = active;
    return this.subs.save(sub);
  }

  listDeliveries(tenantId: string): Promise<WebhookDeliveryEntity[]> {
    return this.deliveries.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  /** Émet un événement vers tous les abonnements actifs concernés du tenant. */
  async dispatch(
    event: string,
    tenantId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const subscriptions = await this.subs.find({ where: { tenantId, active: true } });
    const targets = subscriptions.filter((s) => s.events.includes(event));
    const payload = { event, tenantId, data, occurredAt: new Date().toISOString() };

    for (const sub of targets) {
      const delivery = await this.deliveries.save(
        this.deliveries.create({
          id: randomUUID(),
          tenantId,
          subscriptionId: sub.id,
          event,
          payload,
          status: 'PENDING',
          attempts: 0,
        }),
      );
      try {
        await this.sender.send(sub.url, payload);
        delivery.status = 'SUCCESS';
        delivery.attempts = 1;
      } catch (e) {
        delivery.status = 'FAILED';
        delivery.attempts = 1;
        delivery.lastError = (e as Error).message;
        this.logger.warn(`Webhook ${sub.url} échoué: ${(e as Error).message}`);
      }
      await this.deliveries.save(delivery);
    }
  }

  @OnEvent('sale.created', { async: true, promisify: true })
  async onSaleCreated(event: SaleCreatedEvent): Promise<void> {
    try {
      await this.dispatch('sale.created', event.tenantId, { saleId: event.saleId });
    } catch (e) {
      this.logger.warn(`Dispatch webhook sale.created échoué: ${(e as Error).message}`);
    }
  }
}
