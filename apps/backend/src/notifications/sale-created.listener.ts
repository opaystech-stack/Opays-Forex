import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationsService } from './notifications.service';

export interface SaleCreatedEvent {
  tenantId: string;
  saleId: string;
}

@Injectable()
export class SaleCreatedListener {
  private readonly logger = new Logger(SaleCreatedListener.name);

  constructor(private readonly notifications: NotificationsService) {}

  @OnEvent('sale.created', { async: true, promisify: true })
  async handle(event: SaleCreatedEvent): Promise<void> {
    try {
      await this.notifications.notifySale(event.tenantId, event.saleId);
    } catch (e) {
      // Une notification ne doit jamais faire échouer une vente.
      this.logger.warn(`Notification de vente échouée: ${(e as Error).message}`);
    }
  }
}
