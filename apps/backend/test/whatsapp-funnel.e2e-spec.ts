import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — tunnel de commande WhatsApp & Agent Convertisseur (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  async function registerTenant(suffix: string): Promise<string> {
    const res = await request(server())
      .post('/auth/register')
      .send({ businessName: `WA ${suffix}`, name: `U ${suffix}`, phone: `+243789000${suffix}`, password: 'motdepasse123' })
      .expect(201);
    return res.body.accessToken;
  }

  async function seedCatalog(auth: Record<string, string>) {
    const robe = (await request(server()).post('/products').set(auth)
      .send({ name: 'Robe rouge M', sellingPriceMinor: 2500, currency: 'USD' }).expect(201)).body;
    const perle = (await request(server()).post('/products').set(auth)
      .send({ name: 'Perle bleue', sellingPriceMinor: 500, currency: 'USD' }).expect(201)).body;
    await request(server()).post('/stock/movements').set(auth)
      .send({ productId: robe.id, type: 'IN', quantity: 10, unitCostMinor: 1500 }).expect(201);
    await request(server()).post('/stock/movements').set(auth)
      .send({ productId: perle.id, type: 'IN', quantity: 10, unitCostMinor: 200 }).expect(201);
    return { robe, perle };
  }

  it('message entrant → brouillon rapproché → confirmation → vente (stock décrémenté)', async () => {
    const token = await registerTenant('9a');
    const auth = { Authorization: `Bearer ${token}` };
    const { robe, perle } = await seedCatalog(auth);

    const draft = (await request(server())
      .post('/whatsapp/inbound')
      .set(auth)
      .send({ customerPhone: '+243700111222', message: 'Bonjour, je veux 2 robes rouges et 1 perle bleue' })
      .expect(201)).body;
    expect(draft.status).toBe('DRAFT');
    expect(draft.items).toHaveLength(2);
    expect(draft.items.every((i: any) => i.matched)).toBe(true);
    expect(draft.totalMinor).toBe(2 * 2500 + 1 * 500);

    // Le commerçant est notifié.
    const messages = (await request(server()).get('/notifications/messages').set(auth).expect(200)).body;
    expect(messages.find((m: any) => m.kind === 'WHATSAPP_ORDER')).toBeDefined();

    // Confirmation → vente créée.
    const confirmed = (await request(server()).post(`/whatsapp/orders/${draft.id}/confirm`).set(auth).expect(200)).body;
    expect(confirmed.status).toBe('CONFIRMED');
    expect(confirmed.saleId).toBeTruthy();

    // Stock décrémenté.
    expect((await request(server()).get(`/products/${robe.id}/stock`).set(auth).expect(200)).body.quantity).toBe(8);
    expect((await request(server()).get(`/products/${perle.id}/stock`).set(auth).expect(200)).body.quantity).toBe(9);
  });

  it('refuse la confirmation si un article n\'est pas rapproché', async () => {
    const token = await registerTenant('9b');
    const auth = { Authorization: `Bearer ${token}` };
    await seedCatalog(auth);

    const draft = (await request(server())
      .post('/whatsapp/inbound')
      .set(auth)
      .send({ customerPhone: '+243700333444', message: '3 chaussures vertes' })
      .expect(201)).body;
    expect(draft.items[0].matched).toBe(false);

    await request(server()).post(`/whatsapp/orders/${draft.id}/confirm`).set(auth).expect(400);
  });

  it('Agent Convertisseur relance les brouillons en attente', async () => {
    const token = await registerTenant('9c');
    const auth = { Authorization: `Bearer ${token}` };
    await seedCatalog(auth);
    await request(server()).post('/whatsapp/inbound').set(auth)
      .send({ customerPhone: '+243700555666', message: '1 perle bleue' }).expect(201);

    const run = (await request(server()).post('/agents/whatsapp-converter/run').set(auth).expect(200)).body;
    expect(run.agent).toBe('whatsapp-converter');
    expect(run.pending).toBeGreaterThanOrEqual(1);
    expect(run.remindersSent).toBeGreaterThanOrEqual(1);

    const messages = (await request(server()).get('/notifications/messages').set(auth).expect(200)).body;
    expect(messages.find((m: any) => m.kind === 'WHATSAPP_FOLLOWUP')).toBeDefined();
  });

  it('cloisonne les commandes WhatsApp par tenant', async () => {
    const a = await registerTenant('9d');
    const b = await registerTenant('9e');
    const authA = { Authorization: `Bearer ${a}` };
    await seedCatalog(authA);
    await request(server()).post('/whatsapp/inbound').set(authA)
      .send({ customerPhone: '+243700777888', message: '1 perle bleue' }).expect(201);

    const ordersB = (await request(server()).get('/whatsapp/orders').set({ Authorization: `Bearer ${b}` }).expect(200)).body;
    expect(ordersB).toHaveLength(0);
  });
});
