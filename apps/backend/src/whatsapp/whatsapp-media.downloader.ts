import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { UploadedFileLike } from '../ai/ai-provider';

/**
 * Référence d'un média (image) reçu via le webhook WhatsApp entrant.
 *
 * Le provider WhatsApp expose soit une URL de média temporaire (`url`), soit un identifiant de
 * média (`mediaId`) à résoudre via l'API Graph. La forme est normalisée par l'abstraction
 * `WhatsAppProvider` (steering : intégration WhatsApp toujours derrière une interface).
 */
export interface InboundMediaRef {
  /** URL temporaire de téléchargement du média (si fournie directement par le provider). */
  readonly url?: string | null;
  /** Identifiant de média à résoudre via l'API (alternative à `url`). */
  readonly mediaId?: string | null;
  /** Type MIME annoncé (ex. image/jpeg, image/png). */
  readonly mimeType: string;
}

/**
 * Abstraction de téléchargement des médias WhatsApp entrants (R13.2).
 *
 * Découplée de l'implémentation réseau afin de pouvoir basculer du proto (OpenWA) vers la
 * Business API sans toucher au métier, et d'injecter une implémentation mock en test.
 */
export interface WhatsAppMediaDownloader {
  /** Télécharge le média référencé et le renvoie sous forme de fichier exploitable par l'OCR. */
  download(ref: InboundMediaRef): Promise<UploadedFileLike>;
}

/** Jeton d'injection du téléchargeur de médias WhatsApp. */
export const WHATSAPP_MEDIA_DOWNLOADER = 'WHATSAPP_MEDIA_DOWNLOADER';

/**
 * Implémentation HTTP : récupère le média via `fetch` sur l'URL temporaire fournie par le
 * provider. Un jeton d'accès optionnel (`WHATSAPP_MEDIA_TOKEN`) est ajouté en `Authorization`
 * lorsque l'API l'exige. Le jeton n'est jamais journalisé.
 */
@Injectable()
export class HttpWhatsAppMediaDownloader implements WhatsAppMediaDownloader {
  private readonly logger = new Logger('WhatsAppMedia');

  async download(ref: InboundMediaRef): Promise<UploadedFileLike> {
    if (!ref.url) {
      // En proto, seul le téléchargement par URL directe est pris en charge ; la résolution par
      // `mediaId` (API Graph) sera branchée avec la Business API.
      throw new BadRequestException(
        'Média WhatsApp sans URL de téléchargement : résolution par mediaId non disponible.',
      );
    }

    const headers: Record<string, string> = {};
    const token = process.env.WHATSAPP_MEDIA_TOKEN;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(ref.url, { headers });
    if (!response.ok) {
      this.logger.warn(`Échec du téléchargement du média WhatsApp (HTTP ${response.status}).`);
      throw new BadRequestException('Téléchargement du média WhatsApp impossible.');
    }
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const extension = ref.mimeType.includes('png') ? 'png' : 'jpg';
    return {
      buffer,
      originalname: `whatsapp-inbound.${extension}`,
      size: buffer.length,
    };
  }
}
