import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common/auth/decorators';
import { TenantResolverService } from './tenant-resolver.service';
import { OipRuntimeService } from './oip-runtime.service';
import { WhatsAppClientService } from './whatsapp-client.service';
import { COMMON_SKILLS, OipSkill, skillsForSector } from './skills/catalog';

/**
 * `OipWhatsAppController` — point d'entrée WhatsApp Cloud API pour la Sandbox OIP.
 *
 * Flux (anti-usurpation garanti) :
 *   GET  /api/whatsapp/webhook  → vérification du challenge Meta (hub.verify_token)
 *   POST /api/whatsapp/webhook  → message entrant :
 *     1. extraction `from` + texte ;
 *     2. `resolveTenantByPhone(from)` → tenantId SERVEUR (jamais du payload) ;
 *     3. sélection de la Skill (catalogue) + injection du tenantId dans le contexte SDK ;
 *     4. exécution sandboxée via `OipRuntimeService` ;
 *     5. renvoi de la réponse au marchand via `WhatsAppClientService`.
 *
 * Route publique (pas de JWT) : c'est un webhook Meta. Aucun secret journalisé.
 */
@Controller('api/whatsapp')
export class OipWhatsAppController {
  constructor(
    private readonly resolver: TenantResolverService,
    private readonly runtime: OipRuntimeService,
    private readonly whatsapp: WhatsAppClientService,
  ) {}

  /** Vérification du webhook Meta Cloud API (GET). */
  @Get('webhook')
  @Public()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    const expected = process.env.WHATSAPP_VERIFY_TOKEN ?? '';
    if (mode === 'subscribe' && token === expected) {
      return challenge;
    }
    return '';
  }

  /** Réception d'un message entrant (POST). */
  @Post('webhook')
  @Public()
  @HttpCode(200)
  async inbound(@Req() req: Request, @Body() body: unknown): Promise<{ status: string }> {
    const { from, text } = extractInbound(body);
    if (!from) {
      // Charge non reconnue (ex. statut de livraison, echo) : acquittement 200.
      return { status: 'IGNORED' };
    }

    // 1. Résolution SERVEUR du tenant (anti-usurpation).
    const tenantId = await this.resolver.resolveTenantByPhone(from);
    if (!tenantId) {
      await this.whatsapp.sendTextMessage(
        from,
        'Numéro non reconnu sur OpaysBiz. Contactez votre administrateur.',
      );
      return { status: 'UNKNOWN_SENDER' };
    }

    // 2. Sélection de la Skill + args.
    const { skill, args } = this.selectSkill(text);
    const skillCode = buildSkillCode(skill, args);

    // 3. Exécution sandboxée (tenantId injecté par le runtime, non écrasable).
    const result = await this.runtime.handleWhatsAppMessage({
      from,
      skillId: skill.id,
      skillCode,
      args,
      sessionId: from,
    });

    // 4. Réponse au marchand.
    const reply = formatReply(result, skill);
    await this.whatsapp.sendTextMessage(from, reply);
    return { status: 'OK' };
  }

  /**
   * Route un texte libre vers une Skill du catalogue (mots-clés sur l'intent).
   * Par défaut : `customer.list` (lecture sûre) si aucune correspondance.
   */
  private selectSkill(text: string): { skill: OipSkill; args: Record<string, unknown> } {
    const skills = skillsForSector('');
    const q = text.toLowerCase();
    const matched = skills.find((s) => q.includes(s.id) || s.intent.toLowerCase().split(' ').some((w) => w.length > 4 && q.includes(w)));
    const skill = matched ?? COMMON_SKILLS.find((s) => s.id === 'customer.list')!;

    let args: Record<string, unknown> = {};
    if (text.trim().startsWith('{')) {
      try {
        args = JSON.parse(text);
      } catch {
        args = {};
      }
    }
    return { skill, args };
  }
}

/** Extrait `from` + texte d'un payload WhatsApp Cloud API (défensivement). */
interface WhatsAppWebhookMessage {
  from?: string;
  type?: string;
  text?: { body?: string };
}
interface WhatsAppWebhookValue {
  messages?: WhatsAppWebhookMessage[];
}
interface WhatsAppWebhookChange {
  value?: WhatsAppWebhookValue;
}
interface WhatsAppWebhookEntry {
  changes?: WhatsAppWebhookChange[];
}
function extractInbound(body: unknown): { from?: string; text: string } {
  const entry = (body as { entry?: WhatsAppWebhookEntry[] }).entry;
  const message = entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message) return { text: '' };
  return { from: message.from, text: message.text?.body ?? '' };
}

/** Construit le code JS exécuté dans la Sandbox à partir de la Skill choisie. */
function buildSkillCode(skill: OipSkill, args: Record<string, unknown>): string {
  const a = JSON.stringify(args);
  switch (skill.sdk) {
    case 'creerVente':
      return `const r = await sdk.creerVente(${a}.lines ? ${a} : { lines: [] }); return r;`;
    case 'creerFacture':
      return `const r = await sdk.creerFacture(${a}); return r;`;
    case 'enregistrerMouvement':
      return `const r = await sdk.enregistrerMouvement(${a}); return r;`;
    case 'getStock':
      return `const r = await sdk.getStock(${JSON.stringify(args.productId ?? '')}); return r;`;
    case 'autoBulkBreak':
      return `const r = await sdk.autoBulkBreak(${JSON.stringify(args.productId ?? '')}, ${Number(args.requestedRetailQty ?? 1)}); return r;`;
    case 'listCustomers':
      return `const r = await sdk.listCustomers(); return { count: r.length, items: r.slice(0, 10) };`;
    case 'listProducts':
      return `const r = await sdk.listProducts(); return { count: r.length, items: r.slice(0, 10) };`;
    default:
      return `return { echo: true };`;
  }
}

/** Formate la réponse texte renvoyée au marchand. */
function formatReply(
  result: { ok: boolean; result?: unknown; error?: string } | null,
  skill: OipSkill,
): string {
  if (!result) return 'Commande non traitée (expéditeur inconnu).';
  if (!result.ok) return `Échec (${skill.id}) : ${result.error ?? 'erreur inconnue'}`;
  return `${skill.description}\n\n${JSON.stringify(result.result, null, 2).slice(0, 1500)}`;
}
