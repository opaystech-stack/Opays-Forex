import { Injectable } from '@nestjs/common';
import { WebhookSender } from './webhook-sender';

/** Émetteur déterministe (tests / local) : succès sans appel réseau. */
@Injectable()
export class MockWebhookSender implements WebhookSender {
  async send(_url: string, _payload: Record<string, unknown>): Promise<void> {
    // No-op : la livraison est considérée comme réussie.
  }
}
