import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — WhatsApp & notifications (e2e)', () => {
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

  async function registerTenant(suffix: string): Promise<{ token: string; phone: string }> {
    const phone = `+243780000${suffix}`;
    const res = await request(server())
      .post('/auth/register')
      .send({ businessName: `Notif ${suffix}`, name: `User ${suffix}`, phone, password: 'motdepasse123' })
      .expect(201);
    return { token: res.body.accessToken, phone };
  }

  it('une vente déclenche une notification au propriétaire + alerte stock faible', async () => {
    const { token, phone } = await registerTenant('3a');
    const auth = { Authorization: `Bearer ${token}` };

    const product = (await request(server())
      .post('/products')
      .set(auth)
      .send({ name: 'Robe wax', sellingPriceMinor: 2500, currency: 'USD', lowStockThreshold: 10 })
      .expect(201)).body;

    await request(server())
      .post('/stock/movements')
      .set(auth)
      .send({ productId: product.id, type: 'IN', quantity: 12, unitCostMinor: 1500 })
      .expect(201);

    await request(server())
      .post('/sales')
      .set(auth)
      .send({ currency: 'USD', lines: [{ productId: product.id, quantity: 3, unitPriceMinor: 2500 }] })
      .expect(201);

    const messages = (await request(server()).get('/notifications/messages').set(auth).expect(200)).body;
    const sale = messages.find((m: any) => m.kind === 'SALE');
    const lowStock = messages.find((m: any) => m.kind === 'LOW_STOCK');

    expect(sale).toBeDefined();
    expect(sale.toPhone).toBe(phone);
    expect(sale.status).toBe('SENT');
    expect(sale.body).toContain('75.00 USD');

    // Stock restant 12 - 3 = 9 ≤ seuil 10 → alerte.
    expect(lowStock).toBeDefined();
    expect(lowStock.body).toContain('Robe wax');
  });

  it('relance les crédits en retard avec une tonalité ferme', async () => {
    const { token } = await registerTenant('3b');
    const auth = { Authorization: `Bearer ${token}` };

    const customer = (await request(server())
      .post('/customers')
      .set(auth)
      .send({ name: 'M. Okemba', phone: '+243700111222' })
      .expect(201)).body;

    await request(server())
      .post('/credits')
      .set(auth)
      .send({ customerId: customer.id, principalMinor: 12000, currency: 'USD', dueDate: '2020-01-01' })
      .expect(201);

    const run = (await request(server()).post('/notifications/run-credit-reminders').set(auth).expect(200)).body;
    expect(run.sent).toBe(1);

    const messages = (await request(server()).get('/notifications/messages').set(auth).expect(200)).body;
    const reminder = messages.find((m: any) => m.kind === 'CREDIT_REMINDER');
    expect(reminder).toBeDefined();
    expect(reminder.toPhone).toBe('+243700111222');
    expect(reminder.body).toMatch(/retard de \d+ jours/i); // tonalité ferme (> 7 j)
  });

  it('envoie un résumé journalier au propriétaire', async () => {
    const { token, phone } = await registerTenant('3c');
    const auth = { Authorization: `Bearer ${token}` };

    const store = (await request(server()).post('/stores').set(auth).send({ name: 'Kindu' }).expect(201)).body;
    const product = (await request(server())
      .post('/products')
      .set(auth)
      .send({ name: 'Perles', sellingPriceMinor: 500, currency: 'USD' })
      .expect(201)).body;
    await request(server())
      .post('/stock/movements')
      .set(auth)
      .send({ productId: product.id, storeId: store.id, type: 'IN', quantity: 50, unitCostMinor: 200 })
      .expect(201);
    await request(server())
      .post('/sales')
      .set(auth)
      .send({ storeId: store.id, currency: 'USD', lines: [{ productId: product.id, quantity: 4, unitPriceMinor: 500 }] })
      .expect(201);

    const run = (await request(server()).post('/notifications/run-daily-summary').set(auth).expect(200)).body;
    expect(run.sent).toBe(true);

    const messages = (await request(server()).get('/notifications/messages').set(auth).expect(200)).body;
    const summary = messages.find((m: any) => m.kind === 'DAILY_SUMMARY');
    expect(summary).toBeDefined();
    expect(summary.toPhone).toBe(phone);
    expect(summary.body).toContain('Kindu');
  });

  it('cloisonne les notifications par tenant', async () => {
    const a = await registerTenant('3d');
    const b = await registerTenant('3e');
    const authA = { Authorization: `Bearer ${a.token}` };

    const product = (await request(server())
      .post('/products')
      .set(authA)
      .send({ name: 'X', sellingPriceMinor: 100, currency: 'USD' })
      .expect(201)).body;
    await request(server()).post('/stock/movements').set(authA).send({ productId: product.id, type: 'IN', quantity: 5, unitCostMinor: 50 }).expect(201);
    await request(server()).post('/sales').set(authA).send({ currency: 'USD', lines: [{ productId: product.id, quantity: 1, unitPriceMinor: 100 }] }).expect(201);

    const msgB = (await request(server()).get('/notifications/messages').set({ Authorization: `Bearer ${b.token}` }).expect(200)).body;
    expect(msgB).toHaveLength(0);
  });
});
