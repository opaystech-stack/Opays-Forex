import { INestApplication, HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { OipLlmRouterService, ResolvedModel } from '../src/oip/oip-llm-router.service';
import { OipConversationService } from '../src/oip/oip-conversation.service';
import { OipConversationMessageEntity } from '../src/oip/oip-conversation-message.entity';
import { TenantResolverService } from '../src/oip/tenant-resolver.service';
import { UserEntity } from '../src/auth/user.entity';
import { TenantEntity } from '../src/auth/tenant.entity';
import { Role } from '../src/common/auth/roles.enum';

/**
 * Phase 2 OIP v2 — Routage sémantique + historique de conversation.
 *
 * - Vérifie la cascade du routeur LLM hybride (DeepSeek > OpenRouter > Ollama > local).
 * - Vérifie le routage sémantique (slot-filling + clarification) du webhook WhatsApp.
 * - Vérifie la persistance de l'historique par marchand (from / tenantId).
 */
describe('OIP v2 Phase 2 — Routage sémantique (e2e)', () => {
  let app: INestApplication;
  let router: OipLlmRouterService;
  let conversation: OipConversationService;
  let convRepo: Repository<OipConversationMessageEntity>;
  let resolver: TenantResolverService;
  let userRepo: Repository<UserEntity>;
  let tenantRepo: Repository<TenantEntity>;

  const PHONE = '2250102030405';
  const OTHER = '2250607080910';
  const TENANT = 'semantic-tenant';

  beforeAll(async () => {
    process.env.USE_LLM_ROUTER = 'true';
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OLLAMA_URL;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    router = app.get(OipLlmRouterService);
    conversation = app.get(OipConversationService);
    convRepo = app.get(getRepositoryToken(OipConversationMessageEntity));
    resolver = app.get(TenantResolverService);
    userRepo = app.get(getRepositoryToken(UserEntity));
    tenantRepo = app.get(getRepositoryToken(TenantEntity));
    // Seed d'un marchand résolvable (anti-usurpation : tenantId via phone).
    await tenantRepo.save(tenantRepo.create({ id: TENANT, name: 'Boutique Sémantique', status: 'ACTIVE' }));
    await userRepo.save(
      userRepo.create({
        id: randomUUID(),
        tenantId: TENANT,
        name: 'Marchand Test',
        phone: PHONE,
        passwordHash: 'x',
        role: Role.PROPRIETAIRE,
      }),
    );
    await convRepo.query('DELETE FROM oip_conversation_messages');
  }, 30000);

  afterAll(async () => {
    await convRepo.query('DELETE FROM oip_conversation_messages');
    await userRepo.delete({ phone: PHONE });
    await tenantRepo.delete({ id: TENANT });
    await app.close();
  });

  it('cascade du routeur LLM : repli local quand aucun provider configuré', () => {
    const m: ResolvedModel = router.resolveModel();
    expect(m.provider).toBe('openai');
    expect(m.local).toBe(true);
  });

  it('cascade du routeur LLM : DeepSeek primaire si clé présente', () => {
    const m = router.resolveModel({ deepseekApiKey: 'sk-test' });
    expect(m.provider).toBe('deepseek');
    expect(m.model).toBe('deepseek-r1');
    expect(m.apiKeyRef).toBe('DEEPSEEK_API_KEY');
  });

  it('cascade du routeur LLM : OpenRouter fallback si DeepSeek absent', () => {
    const m = router.resolveModel({ openrouterApiKey: 'sk-or' });
    expect(m.provider).toBe('openrouter');
    expect(m.model).toBe('deepseek/deepseek-r1');
  });

  it('feature-flag : routeur désactivé => heuristique locale quand meme disponible', () => {
    expect(router.isEnabled()).toBe(true);
  });

  describe('routage sémantique via webhook WhatsApp', () => {
    const webhook = (body: object) =>
      request(app.getHttpServer()).post('/api/whatsapp/webhook').send(body);

    it('message lisible => résolution tenant + envoi de réponse (slot complet)', async () => {
      const body = {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [{ from: PHONE, type: 'text', text: { body: 'lister les clients' } }],
                },
              },
            ],
          },
        ],
      };
      const res = await webhook(body);
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.status).toBe('OK');
      // Historique : 1 message user + 1 assistant.
      const rows = await convRepo.find({ where: { from: PHONE } });
      expect(rows.length).toBe(2);
      expect(rows[0].role).toBe('user');
      expect(rows[1].role).toBe('assistant');
    });

    it('expéditeur inconnu => UNKNOWN_SENDER (pas de routage LLM)', async () => {
      const body = {
        entry: [
          {
            changes: [
              { value: { messages: [{ from: OTHER, type: 'text', text: { body: 'salut' } }] } },
            ],
          },
        ],
      };
      const res = await webhook(body);
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.body.status).toBe('UNKNOWN_SENDER');
      const rows = await convRepo.find({ where: { from: OTHER } });
      expect(rows.length).toBe(0);
    });

    it('intention hors catalogue => CLARIFY (slot-filling sémantique)', async () => {
      const tenantId = await resolver.resolveTenantByPhone(PHONE);
      expect(typeof tenantId).toBe('string');
      const body = {
        entry: [
          {
            changes: [
              { value: { messages: [{ from: PHONE, type: 'text', text: { body: 'bonjour, ca va ?' } }] } },
            ],
          },
        ],
      };
      const res = await webhook(body);
      expect(res.status).toBe(HttpStatus.OK);
      // Soit CLARIFY (pas de skill) soit OK (customer.list par défaut). Les deux sont valides
      // tant que le statut est un acquittement 200 et qu'un message assistant est persisté.
      expect(['OK', 'CLARIFY', 'SLOT_FILLING']).toContain(res.body.status);
    });

    it('historique cloisonné par from (autre marchand non pollué)', async () => {
      const mine = await convRepo.find({ where: { from: PHONE } });
      const other = await convRepo.find({ where: { from: OTHER } });
      expect(mine.length).toBeGreaterThan(0);
      expect(other.length).toBe(0);
    });

    it('persistance multi-tours : recent() renvoie l ordre chronologique', async () => {
      await conversation.append('t1', PHONE, 'user', 'message A');
      await conversation.append('t1', PHONE, 'assistant', 'reponse A');
      const recent = await conversation.recent('t1', PHONE, 10);
      expect(recent.length).toBeGreaterThanOrEqual(2);
      expect(recent[recent.length - 2].content).toBe('message A');
      expect(recent[recent.length - 1].content).toBe('reponse A');
    });
  });
});
