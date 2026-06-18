import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutboundMessage, WhatsAppProvider } from './whatsapp-provider';

/**
 * Provider WhatsApp de développement/proto (WHATSAPP_PROVIDER=log).
 * N'émet rien réellement : journalise et renvoie un identifiant fictif.
 * La trace authoritative est l'outbox `whatsapp_messages`.
 *
 * En production, remplacer par un provider Business API (Meta/360dialog/Twilio).
 */
@Injectable()
export class LogWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger('WhatsApp');

  async send(message: OutboundMessage): Promise<{ providerId?: string }> {
    this.logger.debug(`[log] → ${message.to} : ${message.body}`);
    return { providerId: `log-${randomUUID()}` };
  }
}
