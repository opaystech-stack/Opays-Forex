import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Client léger de l'API WhatsApp Cloud (Meta Graph API).
 *
 * Responsabilités :
 *  - `sendTextMessage(to, text)` : réponse texte au marchand ;
 *  - `downloadMedia(mediaId)` : résolution + téléchargement d'un média entrant.
 *
 * Tokens lus via ConfigService (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`).
 * Aucun secret n'est journalisé. `fetch` natif (pas de dépendance réseau externe).
 */
@Injectable()
export class WhatsAppClientService {
  private readonly logger = new Logger(WhatsAppClientService.name);
  private readonly graphBase = 'https://graph.facebook.com/v19.0';

  constructor(private readonly config: ConfigService) {}

  private get token(): string {
    return this.config.get<string>('WHATSAPP_TOKEN') ?? '';
  }

  private get phoneId(): string {
    return this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID') ?? '';
  }

  /** Envoie un message texte au numéro `to` via l'API Cloud WhatsApp. */
  async sendTextMessage(to: string, text: string): Promise<void> {
    if (!this.token || !this.phoneId) {
      this.logger.warn('WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID manquants : message non envoyé.');
      return;
    }
    const url = `${this.graphBase}/${this.phoneId}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: text },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      this.logger.warn(`Échec envoi WhatsApp (HTTP ${res.status}): ${detail.slice(0, 200)}`);
    }
  }

  /**
   * Résout et télécharge un média WhatsApp par son `mediaId`.
   * Retourne le buffer binaire et le type MIME, ou `null` en cas d'échec.
   */
  async downloadMedia(mediaId: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!this.token) {
      this.logger.warn('WHATSAPP_TOKEN manquant : média non téléchargé.');
      return null;
    }
    // 1. Résolution de l'URL temporaire du média.
    const meta = await fetch(`${this.graphBase}/${mediaId}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!meta.ok) {
      this.logger.warn(`Résolution média WhatsApp impossible (HTTP ${meta.status}).`);
      return null;
    }
    const metaJson = (await meta.json()) as { url?: string; mime_type?: string };
    if (!metaJson.url) {
      this.logger.warn('Méta-média WhatsApp sans URL.');
      return null;
    }
    // 2. Téléchargement du binaire (ré-utilise le même jeton).
    const bin = await fetch(metaJson.url, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!bin.ok) {
      this.logger.warn(`Téléchargement média WhatsApp impossible (HTTP ${bin.status}).`);
      return null;
    }
    const arrayBuffer = await bin.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer), mimeType: metaJson.mime_type ?? 'application/octet-stream' };
  }
}
