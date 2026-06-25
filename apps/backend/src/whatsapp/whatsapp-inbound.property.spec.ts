import { ForbiddenException } from '@nestjs/common';
import fc from 'fast-check';

import { WhatsAppInboundMessageEntity } from '../rag/entities/whatsapp-inbound-message.entity';
import { computeWebhookSignature } from './domain/webhook-signature';
import {
  InboundImageEvent,
  WhatsAppInboundService,
} from './whatsapp-inbound.service';

/**
 * Property 16 — Idempotence et authenticité du webhook WhatsApp entrant (task 10.3).
 *
 * Feature: intelligent-stock-rag-ocr, Property 16: Pour toute séquence de webhooks WhatsApp
 * entrants (y compris rejeux et signatures invalides), un webhook n'est traité que si sa signature
 * est valide, et AU PLUS UN traitement (un seul Brouillon_Alimentation) est produit par identifiant
 * de message, quel que soit le nombre de rejeux.
 *
 * Validates: Requirements 13.1, 13.3
 */

const SECRET = 'test-webhook-secret';

/** Dépôt `whatsapp_inbound_messages` en mémoire : insert idempotent sur la clé primaire. */
function makeInboundRepo() {
  const rows = new Map<string, WhatsAppInboundMessageEntity>();
  return {
    rows,
    findOne: jest.fn(async ({ where }: any) => rows.get(where.messageId) ?? null),
    insert: jest.fn(async (obj: any) => {
      if (rows.has(obj.messageId)) {
        throw new Error('PK conflict'); // simule une collision de rejeu concurrent
      }
      rows.set(obj.messageId, obj as WhatsAppInboundMessageEntity);
      return {};
    }),
    update: jest.fn(async (where: any, partial: any) => {
      const row = rows.get(where.messageId);
      if (row) {
        Object.assign(row, partial);
      }
      return {};
    }),
  };
}

/** Construit la charge brute + signature pour un évènement (signature volontairement fausse si !valid). */
function sign(event: InboundImageEvent, valid: boolean): { rawBody: string; signature: string } {
  const rawBody = JSON.stringify(event);
  // Signature valide = HMAC avec le bon secret ; invalide = HMAC avec un secret différent (même
  // format `sha256=<hex>`, valeur erronée — collision négligeable).
  const signature = computeWebhookSignature(rawBody, valid ? SECRET : `${SECRET}-WRONG`);
  return { rawBody, signature };
}

describe('WhatsAppInboundService — webhook entrant (Property 16)', () => {
  it('Property 16: traité ssi signature valide ; au plus un Brouillon_Alimentation par messageId malgré les rejeux', async () => {
    // Expéditeurs : certains connus (Tenant + Boutique), d'autres inconnus (ignorés).
    const senders: Record<string, { tenantId: string; userId: string; storeId: string } | null> = {
      '+243111111111': { tenantId: 'tenant-A', userId: 'user-A', storeId: 'store-A' },
      '+243222222222': { tenantId: 'tenant-B', userId: 'user-B', storeId: 'store-B' },
      '+243999999999': null, // inconnu
      '+243000000000': null, // inconnu
    };
    const fromPool = Object.keys(senders);

    const eventArb = fc.record({
      msgIdx: fc.integer({ min: 0, max: 3 }), // petit pool ⇒ force les rejeux
      from: fc.constantFrom(...fromPool),
      valid: fc.boolean(),
    });

    await fc.assert(
      fc.asyncProperty(
        fc.array(eventArb, { minLength: 1, maxLength: 40 }),
        async (rawEvents) => {
          const inboundRepo = makeInboundRepo();

          // Média : identification déterministe + téléchargement factice.
          const media = {
            identifySender: jest.fn(async (phone: string) => senders[phone] ?? null),
            downloadImage: jest.fn(async () => ({
              buffer: Buffer.from('img'),
              originalname: 'inbound.jpg',
              size: 3,
            })),
          };

          // Confirmation : compte les Brouillon_Alimentation créés (un par traitement abouti).
          let draftSeq = 0;
          const createdForMessage: string[] = [];
          const confirmations = {
            createFromInbound: jest.fn(async () => ({
              draftId: `draft-${draftSeq++}`,
              token: 'opaque',
              itemCount: 1,
            })),
          };

          const auditCalls: any[] = [];
          const audit = { append: jest.fn(async (e: any) => { auditCalls.push(e); }) };

          const service = new WhatsAppInboundService(
            inboundRepo as any,
            media as any,
            confirmations as any,
            audit as any,
            SECRET,
          );

          // Oracle séquentiel.
          const claimed = new Set<string>();
          let expectedDrafts = 0;
          let expectedIgnored = 0;

          for (const ev of rawEvents) {
            const messageId = `msg-${ev.msgIdx}`;
            const event: InboundImageEvent = {
              messageId,
              from: ev.from,
              media: { url: 'https://media.example/x.jpg', mimeType: 'image/jpeg' },
            };
            const { rawBody, signature } = sign(event, ev.valid);

            if (!ev.valid) {
              // Authenticité (R13.1) : signature invalide ⇒ refus, aucun effet de bord.
              await expect(
                service.handleWebhook({ rawBody, signature, event }),
              ).rejects.toBeInstanceOf(ForbiddenException);
              continue;
            }

            const result = await service.handleWebhook({ rawBody, signature, event });

            if (claimed.has(messageId)) {
              // Rejeu d'un message déjà traité ⇒ no-op idempotent (R13.3).
              expect(result.outcome).toBe('DUPLICATE');
            } else {
              claimed.add(messageId);
              const sender = senders[ev.from];
              if (sender) {
                expect(result.outcome).toBe('PROCESSED');
                createdForMessage.push(messageId);
                expectedDrafts += 1;
              } else {
                expect(result.outcome).toBe('IGNORED_UNKNOWN_SENDER');
                expectedIgnored += 1;
              }
            }
          }

          // Au plus un Brouillon_Alimentation par messageId : le nombre de drafts == nombre de
          // messageId dont le PREMIER traitement valide avait un expéditeur connu.
          expect(confirmations.createFromInbound).toHaveBeenCalledTimes(expectedDrafts);
          expect(new Set(createdForMessage).size).toBe(createdForMessage.length);

          // Un seul WHATSAPP_IGNORED par messageId inconnu (pas de re-journalisation au rejeu).
          const ignoredAudits = auditCalls.filter((e) => e.action === 'WHATSAPP_IGNORED');
          expect(ignoredAudits.length).toBe(expectedIgnored);

          // Idempotence : chaque messageId réclamé n'est persisté qu'une seule fois.
          expect(inboundRepo.rows.size).toBe(claimed.size);
        },
      ),
      { numRuns: 200 },
    );
  });
});
