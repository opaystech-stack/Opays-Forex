import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — analytics, prévisions & durcissement (e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Analytics Co', name: 'Patron', phone: '+243782000001', password: 'motdepasse123' })
      .expect(201);
    token = reg.body.accessToken;

    const product = (await request(app.getHttpServer())
      .post('/products')
      .set({ Authorization: `Bearer ${token}` })
      .send({ name: 'Robe', sellingPriceMinor: 2500, currency: 'USD', lowStockThreshold: 100 })
      .expect(201)).body;
    await request(app.getHttpServer())
      .post('/stock/movements')
      .set({ Authorization: `Bearer ${token}` })
      .send({ productId: product.id, type: 'IN', quantity: 10, unitCostMinor: 1000 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/sales')
      .set({ Authorization: `Bearer ${token}` })
      .send({ currency: 'USD', lines: [{ productId: product.id, quantity: 3, unitPriceMinor: 2500 }] })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('tableau de bord : ventes du jour, top produits, alertes stock', async () => {
    const res = await request(app.getHttpServer()).get('/analytics/dashboard').set(auth()).expect(200);
    expect(res.body.todaySalesMinor).toBe(7500);
    expect(res.body.todaySalesCount).toBe(1);
    expect(res.body.topProducts[0].quantity).toBe(3);
    // Stock 10-3=7 ≤ seuil 100 → produit en alerte.
    expect(res.body.lowStockCount).toBe(1);
  });

  it('séries journalières sur la fenêtre demandée', async () => {
    const res = await request(app.getHttpServer()).get('/analytics/sales-by-day?days=7').set(auth()).expect(200);
    expect(res.body).toHaveLength(7);
    expect(res.body[res.body.length - 1].totalMinor).toBe(7500); // aujourd'hui
  });

  it('prévision sur l\'horizon demandé', async () => {
    const res = await request(app.getHttpServer()).get('/analytics/forecast?days=5').set(auth()).expect(200);
    expect(res.body.method).toBe('linear-trend');
    expect(res.body.predictions).toHaveLength(5);
    expect(res.body.horizon).toBe(5);
  });

  it('durcissement : en-têtes de sécurité présents (helmet)', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
