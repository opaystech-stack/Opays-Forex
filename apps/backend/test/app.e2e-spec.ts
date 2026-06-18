import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health → ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('parcours complet : produit → stock → client → vente → décrément', async () => {
    // 1. Créer un produit (robe rouge à 25,00 USD)
    const productRes = await request(app.getHttpServer())
      .post('/products')
      .send({ name: 'Robe rouge M', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201);
    const productId = productRes.body.id;
    expect(productId).toBeDefined();
    expect(productRes.body.sku).toBeDefined();

    // 2. Entrée de stock : 50 unités à 1500 (coût) l'unité
    await request(app.getHttpServer())
      .post('/stock/movements')
      .send({ productId, type: 'IN', quantity: 50, unitCostMinor: 1500 })
      .expect(201);

    // 3. Stock = 50, valorisation CMUP = 1500
    const stockRes = await request(app.getHttpServer())
      .get(`/products/${productId}/stock`)
      .expect(200);
    expect(stockRes.body.quantity).toBe(50);
    expect(stockRes.body.avgUnitCostMinor).toBe(1500);
    expect(stockRes.body.remainingValueMinor).toBe(75000);

    // 4. Créer un client
    const customerRes = await request(app.getHttpServer())
      .post('/customers')
      .send({ name: 'Marie Tshibola', phone: '+243000000000' })
      .expect(201);
    const customerId = customerRes.body.id;

    // 5. Vente de 3 robes à 2500 → total 7500
    const saleRes = await request(app.getHttpServer())
      .post('/sales')
      .send({
        customerId,
        currency: 'USD',
        lines: [{ productId, quantity: 3, unitPriceMinor: 2500 }],
      })
      .expect(201);
    expect(saleRes.body.totalMinor).toBe(7500);
    expect(saleRes.body.lines).toHaveLength(1);

    // 6. Stock décrémenté : 50 − 3 = 47
    const stockAfter = await request(app.getHttpServer())
      .get(`/products/${productId}/stock`)
      .expect(200);
    expect(stockAfter.body.quantity).toBe(47);

    // 7. Vente avec stock insuffisant → 400
    await request(app.getHttpServer())
      .post('/sales')
      .send({
        currency: 'USD',
        lines: [{ productId, quantity: 1000, unitPriceMinor: 2500 }],
      })
      .expect(400);
  });

  it('refuse une vente dans une devise incohérente avec le produit', async () => {
    const productRes = await request(app.getHttpServer())
      .post('/products')
      .send({ name: 'Perles bleues', sellingPriceMinor: 200, currency: 'USD' })
      .expect(201);
    const productId = productRes.body.id;
    await request(app.getHttpServer())
      .post('/stock/movements')
      .send({ productId, type: 'IN', quantity: 10, unitCostMinor: 100 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/sales')
      .send({ currency: 'CDF', lines: [{ productId, quantity: 1, unitPriceMinor: 500 }] })
      .expect(400);
  });
});
