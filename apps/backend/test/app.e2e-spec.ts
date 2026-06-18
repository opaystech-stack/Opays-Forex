import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — parcours cœur (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        businessName: 'Boutique Marie',
        name: 'Marie',
        phone: '+243800000001',
        password: 'motdepasse123',
      })
      .expect(201);
    token = reg.body.accessToken;
    expect(token).toBeDefined();
    expect(reg.body.user.role).toBe('PROPRIETAIRE');
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('GET /health → ok (public)', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('parcours produit → stock → client → vente → décrément', async () => {
    const productRes = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Robe rouge M', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201);
    const productId = productRes.body.id;

    await request(app.getHttpServer())
      .post('/stock/movements')
      .set(auth())
      .send({ productId, type: 'IN', quantity: 50, unitCostMinor: 1500 })
      .expect(201);

    const stockRes = await request(app.getHttpServer())
      .get(`/products/${productId}/stock`)
      .set(auth())
      .expect(200);
    expect(stockRes.body.quantity).toBe(50);
    expect(stockRes.body.avgUnitCostMinor).toBe(1500);

    const customerRes = await request(app.getHttpServer())
      .post('/customers')
      .set(auth())
      .send({ name: 'Jean Kabongo', phone: '+243800000999' })
      .expect(201);

    const saleRes = await request(app.getHttpServer())
      .post('/sales')
      .set(auth())
      .send({
        customerId: customerRes.body.id,
        currency: 'USD',
        lines: [{ productId, quantity: 3, unitPriceMinor: 2500 }],
      })
      .expect(201);
    expect(saleRes.body.totalMinor).toBe(7500);

    const stockAfter = await request(app.getHttpServer())
      .get(`/products/${productId}/stock`)
      .set(auth())
      .expect(200);
    expect(stockAfter.body.quantity).toBe(47);

    await request(app.getHttpServer())
      .post('/sales')
      .set(auth())
      .send({ currency: 'USD', lines: [{ productId, quantity: 1000, unitPriceMinor: 2500 }] })
      .expect(400);
  });
});
