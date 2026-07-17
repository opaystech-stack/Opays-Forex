import { INestApplication, HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { OipWhatsAppController } from '../src/oip/oip-whatsapp.controller';
import { OipRuntimeService } from '../src/oip/oip-runtime.service';
import { WhatsAppClientService } from '../src/oip/whatsapp-client.service';
import { TenantResolverService } from '../src/oip/tenant-resolver.service';
import { TenantEntity } from '../src/auth/tenant.entity';
import { UserEntity } from '../src/auth/user.entity';

/**
 * e2e — câblage de l'orchestrateur OIP dans le flux WhatsApp entrant.
 *
 * Vérifie (sans réseau réel) :
 *  - GET /api/whatsapp/webhook : validation du challenge Meta (verify_token) ;
 *  - POST inconnu : expéditeur non résolu → message "non reconnu" envoyé ;
 *  - POST connu : tenantId SERVEUR résolu, runtime exécuté, réponse renvoyée.
 *
 * `WhatsAppClientService` et `OipRuntimeService` sont mockés (pas de call Meta).
 */
describe('OIP v2 — WhatsApp inbound wiring (e2e)', () => {
  let app: INestApplication;
  let tenantRepo: Repository<TenantEntity>;
  let userRepo: Repository<UserEntity>;
  let sendText: jest.Mock;
  let handleMsg: jest.Mock;
  let resolveByPhone: jest.Mock;

  const TENANT = 't-oip-wa';
  const PHONE = '22961000099';

  beforeAll(async () => {
    sendText = jest.fn().mockResolvedValue(undefined);
    handleMsg = jest.fn().mockResolvedValue({ ok: true, result: { count: 0 } });
    resolveByPhone = jest.fn().mockImplementation((p: string) => Promise.resolve(p === PHONE ? TENANT : null));

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(WhatsAppClientService)
      .useValue({ sendTextMessage: sendText, downloadMedia: jest.fn().mockResolvedValue(null) })
      .overrideProvider(OipRuntimeService)
      .useValue({ handleWhatsAppMessage: handleMsg })
      .overrideProvider(TenantResolverService)
      .useValue({ resolveTenantByPhone: resolveByPhone, isTenantActive: jest.fn().mockResolvedValue(true) })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    tenantRepo = moduleRef.get(getRepositoryToken(TenantEntity));
    userRepo = moduleRef.get(getRepositoryToken(UserEntity));
    await tenantRepo.save({ id: TENANT, name: 'WA Test', sector: 'BOUTIQUE', status: 'ACTIVE' } as TenantEntity);
    await userRepo.save({
      id: 'u-oip-wa',
      tenantId: TENANT,
      name: 'Marchand WA',
      phone: PHONE,
      passwordHash: 'x',
      role: 'PROPRIETAIRE',
      isActive: true,
    } as UserEntity);
  });

  afterAll(async () => {
    await userRepo.delete({ tenantId: TENANT });
    await tenantRepo.delete({ id: TENANT });
    await app.close();
  });

  function webhookPayload(from: string, textBody: string) {
    return {
      entry: [
        {
          changes: [
            { value: { messages: [{ from, type: 'text', text: { body: textBody } }] } },
          ],
        },
      ],
    };
  }

  it('GET valide le challenge Meta quand verify_token correspond', async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = 'secret-cto';
    const res = await request(app.getHttpServer())
      .get('/api/whatsapp/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'secret-cto', 'hub.challenge': 'CHALLENGE123' });
    expect(res.status).toBe(HttpStatus.OK);
    expect(res.text).toBe('CHALLENGE123');
    delete process.env.WHATSAPP_VERIFY_TOKEN;
  });

  it('GET rejette le challenge si verify_token ne correspond pas', async () => {
    process.env.WHATSAPP_VERIFY_TOKEN = 'secret-cto';
    const res = await request(app.getHttpServer())
      .get('/api/whatsapp/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'mauvais', 'hub.challenge': 'CHALLENGE123' });
    expect(res.status).toBe(HttpStatus.OK);
    expect(res.text).toBe('');
    delete process.env.WHATSAPP_VERIFY_TOKEN;
  });

  it('POST expéditeur inconnu : message "non reconnu" envoyé, runtime non appelé', async () => {
    sendText.mockClear();
    handleMsg.mockClear();
    const res = await request(app.getHttpServer())
      .post('/api/whatsapp/webhook')
      .send(webhookPayload('000000000', 'bonjour'));
    expect(res.status).toBe(HttpStatus.OK);
    expect(handleMsg).not.toHaveBeenCalled();
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText.mock.calls[0][0]).toBe('000000000');
  });

  it('POST expéditeur connu : resolveTenantByPhone + runtime + réponse', async () => {
    sendText.mockClear();
    handleMsg.mockClear();
    const res = await request(app.getHttpServer())
      .post('/api/whatsapp/webhook')
      .send(webhookPayload(PHONE, 'lister les clients'));
    expect(res.status).toBe(HttpStatus.OK);
    expect(handleMsg).toHaveBeenCalledTimes(1);
    const arg = handleMsg.mock.calls[0][0];
    expect(arg.from).toBe(PHONE);
    expect(arg.skillId).toBe('customer.list');
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText.mock.calls[0][0]).toBe(PHONE);
  });
});
