import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditLogService } from '../rag/audit-log.service';
import { WhatsAppInboundMessageEntity } from '../rag/entities/whatsapp-inbound-message.entity';
import { InboundMediaService } from './inbound-media.service';
import { StockFeedConfirmationService } from './stock-feed-confirmation.service';
import { InboundMediaRef } from './whatsapp-media.downloader';
import { verifyWebhookSignature } from './domain/webhook-signature';

/** Jeton d'injection du secret de signature des webhooks WhatsApp entrants. */
export const WHATSAPP_WEBHOOK_SECRET = 'WHATSAPP_WEBHOOK_SECRET';

/** Évènement entrant normalisé (une image de facture). */
export interface InboundImageEvent {
  /** Identifiant de message fourni par WhatsApp (clé d'idempotence, R13.3). */
  readonly messageId: string;
  /** Numéro de l'expéditeur. */
  readonly from: string;
  /** Référence du média image à télécharger. */
  readonly media: InboundMediaRef;
}

/** Statut de traitement d'un webhook entrant (no-op idempotent inclus). */
export type WebhookOutcome =
  | 'PROCESSED'
  | 'DUPLICATE'
  | 'IGNORED_UNKNOWN_SENDER';

export interface WebhookResult {
  readonly outcome: WebhookOutcome;
  readonly draftId?: string;
}

/** Tenant sentinelle pour journaliser un expéditeur inconnu (aucun Tenant réel). */
const UNKNOWN_TENANT = 'UNKNOWN';

/**
 * `WhatsAppInboundService` — orchestration du webhook WhatsApp entrant (R13).
 *
 * Point d'entrée unique et testable de bout en bout (Property 16). Ordre STRICT :
 *  1. Authenticité : vérification HMAC du corps brut AVANT tout traitement (R13.1). Signature
 *     invalide ⇒ `ForbiddenException` (403), aucun effet de bord.
 *  2. Idempotence : « claim » atomique du `messageId` (clé primaire `whatsapp_inbound_messages`).
 *     Un identifiant déjà vu ⇒ no-op (`DUPLICATE`) : AU PLUS UN traitement par message, quels que
 *     soient les rejeux (R13.3).
 *  3. Identification de l'expéditeur (R13.4) ; inconnu ⇒ ignoré + `WHATSAPP_IGNORED` au Journal_Audit
 *     (R13.5).
 *  4. Téléchargement de l'image (R13.2) puis Brouillon_Alimentation + réponse + Lien_Confirmation
 *     (délégué à `StockFeedConfirmationService`, R14).
 *
 * Sécurité : le `messageId` est réclamé AVANT toute identification afin de garantir « au plus un
 * traitement » même en cas de rejeu d'un expéditeur inconnu ; requêtes paramétrées uniquement ;
 * aucun secret ni token journalisé.
 */
@Injectable()
export class WhatsAppInboundService {
  constructor(
    @InjectRepository(WhatsAppInboundMessageEntity)
    private readonly inbound: Repository<WhatsAppInboundMessageEntity>,
    private readonly media: InboundMediaService,
    private readonly confirmations: StockFeedConfirmationService,
    private readonly audit: AuditLogService,
    @Inject(WHATSAPP_WEBHOOK_SECRET)
    private readonly secret: string,
  ) {}

  /**
   * Traite un webhook entrant. `rawBody`/`signature` servent à l'authentification HMAC (R13.1) ;
   * `event` est la charge normalisée déjà validée.
   */
  async handleWebhook(input: {
    rawBody: string;
    signature?: string | null;
    event: InboundImageEvent;
  }): Promise<WebhookResult> {
    // 1. Authenticité AVANT tout traitement (R13.1).
    if (!verifyWebhookSignature(input.rawBody, input.signature, this.secret)) {
      throw new ForbiddenException('Signature du webhook WhatsApp invalide.');
    }

    // 2. Idempotence : claim atomique du messageId (R13.3).
    const claimed = await this.claimMessage(input.event.messageId);
    if (!claimed) {
      return { outcome: 'DUPLICATE' };
    }

    // 3. Identification de l'expéditeur (R13.4).
    const sender = await this.media.identifySender(input.event.from);
    if (!sender) {
      // R13.5 — expéditeur inconnu : ignoré + Journal_Audit. Le messageId reste « consommé »
      // (tenantId nul) afin qu'un rejeu ne re-journalise pas.
      await this.audit.append({
        tenantId: UNKNOWN_TENANT,
        actorId: input.event.from,
        action: 'WHATSAPP_IGNORED',
        targetId: input.event.messageId,
      });
      return { outcome: 'IGNORED_UNKNOWN_SENDER' };
    }

    // Lien d'audit : associer le messageId consommé au Tenant identifié (best-effort).
    await this.inbound
      .update({ messageId: input.event.messageId }, { tenantId: sender.tenantId })
      .catch(() => undefined);

    // 4. Téléchargement de l'image (R13.2) → Brouillon_Alimentation + réponse + lien (R14).
    const image = await this.media.downloadImage(input.event.media);
    const result = await this.confirmations.createFromInbound({
      tenantId: sender.tenantId,
      storeId: sender.storeId,
      senderPhone: input.event.from,
      image,
    });

    return { outcome: 'PROCESSED', draftId: result.draftId };
  }

  /**
   * Réserve un `messageId` de façon idempotente. Retourne `true` si le message est nouveau (et
   * réservé), `false` s'il a déjà été traité. L'insertion sur clé primaire est l'autorité : un
   * conflit (rejeu concurrent) est interprété comme « déjà traité ».
   */
  private async claimMessage(messageId: string): Promise<boolean> {
    const existing = await this.inbound.findOne({ where: { messageId } });
    if (existing) {
      return false;
    }
    try {
      await this.inbound.insert({
        messageId,
        tenantId: null,
        processedAt: new Date(),
      });
      return true;
    } catch {
      // Conflit de clé primaire (course de rejeu) ⇒ déjà réservé par un autre traitement.
      return false;
    }
  }
}
