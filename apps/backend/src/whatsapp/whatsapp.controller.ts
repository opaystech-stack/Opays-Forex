import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public, Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { InboundMessageDto } from './dto/whatsapp.dto';
import { WhatsAppWebhookDto } from './dto/whatsapp-webhook.dto';
import { WhatsAppFunnelService } from './whatsapp-funnel.service';
import { WhatsAppInboundService } from './whatsapp-inbound.service';
import { WhatsAppOrderStatus } from './whatsapp-order.entity';

/**
 * `WhatsAppController` — tunnel WhatsApp (commandes sortantes/entrantes) + webhook entrant.
 *
 * Le gating `@RequiresFeature('whatsapp')` est appliqué PAR ROUTE (et non au niveau de la classe)
 * afin que le webhook entrant — endpoint public authentifié par signature HMAC, sans contexte
 * d'abonnement — ne dépende pas du plan. Les routes du tunnel de commande restent gatées.
 */
@Controller('whatsapp')
export class WhatsAppController {
  constructor(
    private readonly funnel: WhatsAppFunnelService,
    private readonly inboundWebhook: WhatsAppInboundService,
  ) {}

  /**
   * Webhook WhatsApp entrant (R13). PUBLIC (aucun JWT) : l'authentification repose sur la
   * vérification de la signature HMAC du corps BRUT, effectuée AVANT tout traitement (R13.1).
   * Idempotent : un `messageId` déjà traité est un no-op (R13.3). Renvoie toujours 200 pour les
   * charges authentiques (traitée, doublon ou ignorée) ; une signature invalide ⇒ 403.
   *
   * SÉCURITÉ : endpoint exposé au réseau sans JWT — l'accès est contrôlé par la signature HMAC
   * (secret `WHATSAPP_WEBHOOK_SECRET`). Aucun secret/token n'est journalisé.
   */
  @Post('webhook')
  @Public()
  @HttpCode(200)
  async webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Body() dto: WhatsAppWebhookDto,
  ): Promise<WebhookResponse> {
    // Corps brut exact pour le HMAC (activé via `rawBody: true` au bootstrap). Repli défensif sur
    // la sérialisation du corps analysé si le brut est indisponible.
    const rawBody = req.rawBody?.toString('utf8') ?? JSON.stringify(req.body ?? {});
    const signature =
      headerValue(req.headers['x-hub-signature-256']) ??
      headerValue(req.headers['x-hub-signature']);

    const result = await this.inboundWebhook.handleWebhook({
      rawBody,
      signature,
      event: {
        messageId: dto.messageId,
        from: dto.from,
        media: {
          url: dto.image.url ?? null,
          mediaId: dto.image.mediaId ?? null,
          mimeType: dto.image.mimeType,
        },
      },
    });
    return { status: result.outcome };
  }

  @Post('inbound')
  @RequiresFeature('whatsapp')
  @HttpCode(201)
  inbound(@TenantId() tenantId: string, @Body() dto: InboundMessageDto) {
    return this.funnel.inbound(tenantId, dto);
  }

  @Get('orders')
  @RequiresFeature('whatsapp')
  findAll(@TenantId() tenantId: string, @Query('status') status?: WhatsAppOrderStatus) {
    return this.funnel.findAll(tenantId, status);
  }

  @Get('orders/:id')
  @RequiresFeature('whatsapp')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.findOne(tenantId, id);
  }

  @Post('orders/:id/confirm')
  @RequiresFeature('whatsapp')
  @RequiresFeature('whatsapp_orders_auto')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMMERCIAL)
  confirm(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.confirm(tenantId, id);
  }

  @Post('orders/:id/cancel')
  @RequiresFeature('whatsapp')
  @HttpCode(200)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.cancel(tenantId, id);
  }
}

/** Réponse JSON minimale du webhook (statut de traitement). */
interface WebhookResponse {
  status: 'PROCESSED' | 'DUPLICATE' | 'IGNORED_UNKNOWN_SENDER';
}

/** Extrait une valeur d'en-tête HTTP en chaîne unique (gère le cas tableau d'Express). */
function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}
