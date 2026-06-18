import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — API ouverte (clés d\'API & webhooks) (e2e)', () => {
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
      .send({ businessName: 'API Co', name: 'Dev', phone: '+243786000001', password: 'motdepasse123' })
      .expect(201);
    token = reg.body.accessToken;

    const product = (await request(app.getHttpServer())
      .post('/products')
      .set({ Authorization: `Bearer ${token}` })
      .send({ name: 'Robe API', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201)).body;
    productId = product.id;
    await request(app.getHttpServer())
      .post('/stock/movements')
      .set({ Authorization: `Bearer ${token}` })
      .send({ productId, type: 'IN', quantity: 10, unitCostMinor: 1000 })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  describe('Clés d\'API', () => {
    it('autorise une clé valide, rejette absente/invalide/révoquée', async () => {
      const created = (await request(app.getHttpServer())
        .post('/api-keys')
        .set(auth())
        .send({ name: 'Intégration comptable' })
        .expect(201)).body;
      expect(created.key).toMatch(/^opb_/);
      expect(created.prefix.startsWith('opb_')).toBe(true);
      const apiKey = created.key;

      // Clé valide → autorisé.
      const ok = (await request(app.getHttpServer())
        .get('/api/v1/products')
        .set('x-api-key', apiKey)
        .expect(200)).body;
      expect(ok.find((p: any) => p.id === productId)).toBeDefined();

      // Sans clé / clé invalide → 401.
      await request(app.getHttpServer()).get('/api/v1/products').expect(401);
      await request(app.getHttpServer()).get('/api/v1/products').set('x-api-key', 'opb_faux').expect(401);

      // La liste ne révèle jamais le secret.
      const list = (await request(app.getHttpServer()).get('/api-keys').set(auth()).expect(200)).body;
      expect(list[0].key).toBeUndefined();

      // Révocation → 401.
      await request(app.getHttpServer()).post(`/api-keys/${created.id}/revoke`).set(auth()).expect(200);
      await request(app.getHttpServer()).get('/api/v1/products').set('x-api-key', apiKey).expect(401);
    });
  });

  describe('Webhooks sortants', () => {
    it('émet un webhook lors d\'une vente et trace la livraison', async () => {
      await request(app.getHttpServer())
        .post('/webhooks')
        .set(auth())
        .send({ url: 'http://example.test/hook', events: ['sale.created'] })
        .expect(201);

      // Déclenche une vente → événement sale.created.
      await request(app.getHttpServer())
        .post('/sales')
        .set(auth())
        .send({ currency: 'USD', lines: [{ productId, quantity: 2, unitPriceMinor: 2500 }] })
        .expect(201);

      const deliveries = (await request(app.getHttpServer())
        .get('/webhooks/deliveries')
        .set(auth())
        .expect(200)).body;
      const delivery = deliveries.find((d: any) => d.event === 'sale.created');
      expect(delivery).toBeDefined();
      expect(delivery.status).toBe('SUCCESS');
      expect(delivery.payload.data.saleId).toBeDefined();
    });

    it('cloisonne les livraisons par tenant', async () => {
      const reg = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ businessName: 'Autre', name: 'X', phone: '+243786000002', password: 'motdepasse123' })
        .expect(201);
      const otherDeliveries = (await request(app.getHttpServer())
        .get('/webhooks/deliveries')
        .set({ Authorization: `Bearer ${reg.body.accessToken}` })
        .expect(200)).body;
      expect(otherDeliveries).toHaveLength(0);
    });
  });
});
