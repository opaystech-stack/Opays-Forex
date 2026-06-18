import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — liens de commande publics (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let productId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Boutique Lien', name: 'Patron', phone: '+243787000001', password: 'motdepasse123' })
      .expect(201);
    token = reg.body.accessToken;

    const product = (await request(app.getHttpServer())
      .post('/products')
      .set({ Authorization: `Bearer ${token}` })
      .send({ name: 'Robe wax', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201)).body;
    productId = product.id;
    await request(app.getHttpServer())
      .post('/stock/movements')
      .set({ Authorization: `Bearer ${token}` })
      .send({ productId, type: 'IN', quantity: 10, unitCostMinor: 1500 })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('flux complet : génération de lien → page publique → commande client → brouillon commerçant', async () => {
    // 1. Le commerçant génère un lien de commande.
    const link = (await request(app.getHttpServer())
      .post('/stores/order-links')
      .set(auth())
      .send({ productId })
      .expect(201)).body;
    expect(link.linkId).toBeDefined();
    expect(link.url).toContain(`/order/${link.linkId}`);

    // 2. Le client final (NON authentifié) consulte le lien.
    const publicView = (await request(app.getHttpServer())
      .get(`/public/order-links/${link.linkId}`)
      .expect(200)).body;
    expect(publicView.productName).toBe('Robe wax');
    expect(publicView.unitPriceMinor).toBe(2500);
    expect(publicView.businessName).toBe('Boutique Lien');

    // 3. Le client soumet la commande (NON authentifié).
    const submit = (await request(app.getHttpServer())
      .post(`/public/orders/${link.linkId}`)
      .send({ customerName: 'Marie', customerPhone: '+243700111222', address: 'Av. Kasa-Vubu, Kindu', quantity: 3 })
      .expect(201)).body;
    expect(submit.status).toBe('DRAFT');

    // 4. Le commerçant retrouve le brouillon (total = 3 × 2500).
    const orders = (await request(app.getHttpServer()).get('/whatsapp/orders').set(auth()).expect(200)).body;
    const draft = orders.find((o: any) => o.id === submit.orderId);
    expect(draft).toBeDefined();
    expect(draft.totalMinor).toBe(7500);
    expect(draft.items[0].productId).toBe(productId);

    // 5. Confirmation → vente créée, stock décrémenté (10 - 3 = 7).
    await request(app.getHttpServer()).post(`/whatsapp/orders/${draft.id}/confirm`).set(auth()).expect(200);
    const stock = (await request(app.getHttpServer()).get(`/products/${productId}/stock`).set(auth()).expect(200)).body;
    expect(stock.quantity).toBe(7);
  });

  it('lien invalide → 404 (public)', async () => {
    await request(app.getHttpServer()).get('/public/order-links/inexistant').expect(404);
    await request(app.getHttpServer())
      .post('/public/orders/inexistant')
      .send({ customerName: 'Testeur', customerPhone: '+243700000000', quantity: 1 })
      .expect(404);
  });
});
