import { Injectable } from '@nestjs/common';
import { WebhookSender } from './webhook-sender';

/** Émetteur HTTP réel (production) via fetch. */
@Injectable()
export class FetchWebhookSender implements WebhookSender {
  async send(url: string, payload: Record<string, unknown>): Promise<void> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'OpaysBiz-Webhook/1.0' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Webhook a répondu ${res.status}`);
    }
  }
}
