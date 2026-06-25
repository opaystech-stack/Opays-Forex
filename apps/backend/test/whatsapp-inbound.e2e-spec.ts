import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AI_PROVIDER } from '../src/ai/ai-provider';
import type {
  AiProvider,
  OcrInvoiceResult,
  UploadedFileLike,
} from '../src/ai/ai-provider';
import { WHATSAPP_PROVIDER } from '../src/notifications/whatsapp/whatsapp-provider';
import type {
  OutboundMessage,
  WhatsAppProvider,
} from '../src/notifications/whatsapp/whatsapp-provider';
import { WHATSAPP_WEBHOOK_SECRET } from '../src/whatsapp/whatsapp-inbound.service';
import {
  WHATSAPP_MEDIA_DOWNLOADER,
  WhatsAppMediaDownloader,
} from '../src/whatsapp/whatsapp-media.downloader';
import { computeWebhookSignature } from '../src/whatsapp/domain/webhook-signature';
import { StockFeedDraftEntity } from '../src/rag/entities/stock-feed-draft.entity';
import { ConfirmationLinkEntity } from '../src/rag/entities/confirmation-link.entity';
import { WhatsAppInboundMessageEntity } from '../src/rag/entities/whatsapp-inbound-message.entity';

/**
 * Tests d'intégration WhatsApp entrant bout-en-bout (tâche 11.3).
 *
 * Chaîne complète : webhook signé → idempotence → OCR mocké → Brouillon_Alimentation →
 * réponse WhatsApp + Lien_Confirmation → confirmation à usage unique → Mouvement_Stock_IN.
 *
 * _Requirements: 13.1, 13.2, 13.3, 13.4, 14.1, 14.2, 14.4, 14.5_
 *
 * Mocks DÉTERMINISTES injectés par override de providers (aucune modification de la source app) :
 *  - `AI_PROVIDER.ocrInvoice` → lignes de facture fixes.
 *  - `WHATSAPP_MEDIA_DOWNLOADER` → téléchargement d'image factice (pas d'I/O réseau).
 *  - `WHATSAPP_PROVIDER` → capture le message sortant (récap + lien) pour en extraire le token.
 *  - `WHATSAPP_WEBHOOK_SECRET` → secret connu pour calculer une signature HMAC valide.
 */

/** Secret HMAC connu du test (jamais un vrai secret). */
const WEBHOOK_SECRET = 'integration-test-webhook-secret';

/** Lignes OCR déterministes renvoyées par le mock pour chaque image traitée. */
const OCR_RESULT: OcrInvoiceResult = {
  supplier: 'Grossiste Kinshasa',
  currency: 'USD',
  lines: [
    { label: 'Sucre 1kg', quantity: 5, unitPriceMinor: 1200, lineTotalMinor: 6000 },
  ],
};

/** Mock AiProvider : seul `ocrInvoice` est exercé par ce flux. */
class MockAiProvider implements AiProvider {
  async ocrInvoice(): Promise<OcrInvoiceResult> {
    return OCR_RESULT;
  }
  async transcribeAndParse(): Promise<never> {
    throw new Error('non utilisé dans ce test');
  }
  async assistantAsk(): Promise<never> {
    throw new Error('non utilisé dans ce test');
  }
  async scoreCredit(): Promise<never> {
    throw new Error('non utilisé dans ce test');
  }
}

/** Téléchargeur de média factice : renvoie un fichier déterministe sans I/O réseau (R13.2). */
class MockMediaDownloader implements WhatsAppMediaDownloader {
  async download(): Promise<UploadedFileLike> {
    const buffer = Buffer.from('fake-image-bytes');
    return { buffer, originalname: 'whatsapp-inbound.jpg', size: buffer.length };
  }
}

/** Provider WhatsApp capturant : enregistre chaque message sortant (récap + Lien_Confirmation). */
class CapturingWhatsAppProvider implements WhatsAppProvider {
  readonly sent: OutboundMessage[] = [];
  async send(message: OutboundMessage): Promise<{ providerId?: string }> {
    this.sent.push(message);
    return { providerId: `mock-${this.sent.length}` };
  }
}

describe('OpaysBiz backend — WhatsApp entrant bout-en-bout (e2e)', () => {
  let app: INestApplication;
  const whatsapp = new CapturingWhatsAppProvider();

  let drafts: Repository<StockFeedDraftEntity>;
  let links: Repository<ConfirmationLinkEntity>;
  let inbound: Repository<WhatsAppInboundMessageEntity>;

  // État partagé entre les étapes (les `it` s'exécutent dans l'ordre de déclaration).
  let auth: Record<string, string>;
  let senderPhone: string;
  let storeId: string;
  let productId: string;
  let token: string;
  let draftId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_PROVIDER)
      .useValue(new MockAiProvider())
      .overrideProvider(WHATSAPP_MEDIA_DOWNLOADER)
      .useValue(new MockMediaDownloader())
      .overrideProvider(WHATSAPP_PROVIDER)
      .useValue(whatsapp)
      .overrideProvider(WHATSAPP_WEBHOOK_SECRET)
      .useValue(WEBHOOK_SECRET)
      .compile();

    // `rawBody: true` : le corps brut exact est nécessaire à la vérification HMAC (R13.1).
    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    drafts = moduleRef.get<Repository<StockFeedDraftEntity>>(
      getRepositoryToken(StockFeedDraftEntity),
    );
    links = moduleRef.get<Repository<ConfirmationLinkEntity>>(
      getRepositoryToken(ConfirmationLinkEntity),
    );
    inbound = moduleRef.get<Repository<WhatsAppInboundMessageEntity>>(
      getRepositoryToken(WhatsAppInboundMessageEntity),
    );

    // Seed : tenant + Patron (PROPRIETAIRE) dont le téléphone mappe vers le tenant (R13.4),
    // une Boutique (devient la Boutique_Active par défaut), un produit du Catalogue.
    senderPhone = '+243700000111';
    const reg = (
      await request(server())
        .post('/auth/register')
        .send({
          businessName: 'Boutique WA',
          name: 'Patron WA',
          phone: senderPhone,
          password: 'motdepasse123',
        })
        .expect(201)
    ).body;
    auth = { Authorization: `Bearer ${reg.accessToken}` };

    storeId = (
      await request(server()).post('/stores').set(auth).send({ name: 'Boutique centrale' }).expect(201)
    ).body.id;

    productId = (
      await request(server())
        .post('/products')
        .set(auth)
        .send({ name: 'Sucre 1kg', sellingPriceMinor: 2000, currency: 'USD' })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  /** Calcule la signature HMAC `sha256=<hex>` du corps brut exact envoyé. */
  function signed(rawBody: string): string {
    return computeWebhookSignature(rawBody, WEBHOOK_SECRET);
  }

  /** Construit la charge de webhook image pour un `messageId`/expéditeur donnés. */
  function webhookPayload(messageId: string, from: string) {
    return {
      messageId,
      from,
      image: { url: 'https://wa.example/media/inv.jpg', mimeType: 'image/jpeg' },
    };
  }

  const MESSAGE_ID = 'wamid.E2E-INBOUND-1';

  it('webhook signé valide → 200 PROCESSED, brouillon créé + réponse WhatsApp avec lien (R13.1, R13.2, R13.4, R14.1, R14.2)', async () => {
    const raw = JSON.stringify(webhookPayload(MESSAGE_ID, senderPhone));

    const res = await request(server())
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed(raw))
      .send(raw)
      .expect(200);
    expect(res.body.status).toBe('PROCESSED');

    // Brouillon_Alimentation persisté, rattaché au tenant + Boutique_Active (R14.1).
    const allDrafts = await drafts.find();
    expect(allDrafts).toHaveLength(1);
    const draft = allDrafts[0];
    draftId = draft.id;
    expect(draft.source).toBe('WHATSAPP');
    expect(draft.storeId).toBe(storeId);
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({
      label: 'Sucre 1kg',
      quantity: 5,
      unitCostMinor: 1200,
      currency: 'USD',
      productId: null,
    });

    // Réponse WhatsApp automatique : récap + Lien_Confirmation unique (R14.2).
    expect(whatsapp.sent).toHaveLength(1);
    const reply = whatsapp.sent[0];
    expect(reply.to).toBe(senderPhone);
    expect(reply.body).toContain('Sucre 1kg');

    // Extraction du token depuis le Lien_Confirmation du message.
    const match = reply.body.match(/\/stock-feed\/confirm\/([\w-]+)/);
    expect(match).not.toBeNull();
    token = (match as RegExpMatchArray)[1];

    // Le lien est bien associé à un seul brouillon, non utilisé (R14.3).
    const link = await links.findOne({ where: { token } });
    expect(link).not.toBeNull();
    expect(link?.draftId).toBe(draftId);
    expect(link?.tenantId).toBe(draft.tenantId);
    expect(link?.usedAt).toBeNull();
  });

  it('rejeu du MÊME webhook (même messageId) → 200 DUPLICATE, aucun second brouillon (R13.3)', async () => {
    const raw = JSON.stringify(webhookPayload(MESSAGE_ID, senderPhone));

    const res = await request(server())
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed(raw))
      .send(raw)
      .expect(200);
    expect(res.body.status).toBe('DUPLICATE');

    // Idempotence : toujours un seul brouillon, un seul message sortant.
    expect(await drafts.count()).toBe(1);
    expect(whatsapp.sent).toHaveLength(1);
  });

  it('signature invalide → 403, aucun traitement (R13.1)', async () => {
    const raw = JSON.stringify(webhookPayload('wamid.E2E-BAD-SIG', senderPhone));

    await request(server())
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .send(raw)
      .expect(403);

    // Aucun effet de bord : messageId non consommé, aucun brouillon supplémentaire.
    expect(await inbound.findOne({ where: { messageId: 'wamid.E2E-BAD-SIG' } })).toBeNull();
    expect(await drafts.count()).toBe(1);
    expect(whatsapp.sent).toHaveLength(1);
  });

  it('expéditeur inconnu (numéro non mappé) → ignoré, aucun brouillon (R13.5)', async () => {
    const raw = JSON.stringify(webhookPayload('wamid.E2E-UNKNOWN', '+243999999999'));

    const res = await request(server())
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed(raw))
      .send(raw)
      .expect(200);
    expect(res.body.status).toBe('IGNORED_UNKNOWN_SENDER');

    expect(await drafts.count()).toBe(1);
    expect(whatsapp.sent).toHaveLength(1);
  });

  it('confirmation par un Commercant autorisé (résolution productId + unitCostMinor) → Mouvement_Stock_IN (R14.4)', async () => {
    // Le brouillon WhatsApp a productId:null ; on fournit la résolution (tâche 11.1).
    const res = await request(server())
      .post(`/stock-feed/confirm/${token}`)
      .set(auth)
      .send({ resolutions: [{ index: 0, productId, unitCostMinor: 1200 }] })
      .expect(200);
    expect(res.body.draftId).toBe(draftId);
    expect(res.body.movements).toHaveLength(1);
    expect(res.body.movements[0]).toMatchObject({ productId, quantity: 5, unitCostMinor: 1200 });

    // Lien_Confirmation consommé (usedAt renseigné) — état DB réel (R14.5).
    const link = await links.findOne({ where: { token } });
    expect(link?.usedAt).not.toBeNull();

    // Mouvement_Stock_IN créé pour la Boutique_Active : quantité = 5.
    const summary = (
      await request(server()).get(`/stores/${storeId}/stock/${productId}`).set(auth).expect(200)
    ).body;
    expect(summary.quantity).toBe(5);
  });

  it('seconde confirmation du MÊME lien → refusée (409), aucun doublon de stock (R14.5)', async () => {
    await request(server())
      .post(`/stock-feed/confirm/${token}`)
      .set(auth)
      .send({ resolutions: [{ index: 0, productId, unitCostMinor: 1200 }] })
      .expect(409);

    // Stock inchangé : pas de second Mouvement_Stock_IN.
    const summary = (
      await request(server()).get(`/stores/${storeId}/stock/${productId}`).set(auth).expect(200)
    ).body;
    expect(summary.quantity).toBe(5);
  });
});
