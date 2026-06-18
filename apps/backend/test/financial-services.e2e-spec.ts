import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — Services financiers (Phase 11) (e2e)', () => {
  let app: INestApplication;
  let tokenA: string;
  let tokenB: string;

  const authA = () => ({ Authorization: `Bearer ${tokenA}` });
  const authB = () => ({ Authorization: `Bearer ${tokenB}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    // Tenant A : enregistre, crée un produit + stock + quelques ventes (historique pour le scoring).
    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Fin Co A', name: 'Alice', phone: '+243786100001', password: 'motdepasse123' })
      .expect(201);
    tokenA = regA.body.accessToken;

    const product = (await request(app.getHttpServer())
      .post('/products')
      .set(authA())
      .send({ name: 'Robe Fin', sellingPriceMinor: 2500, currency: 'USD' })
      .expect(201)).body;

    await request(app.getHttpServer())
      .post('/stock/movements')
      .set(authA())
      .send({ productId: product.id, type: 'IN', quantity: 100, unitCostMinor: 1000 })
      .expect(201);

    for (let i = 0; i < 3; i += 1) {
      await request(app.getHttpServer())
        .post('/sales')
        .set(authA())
        .send({ currency: 'USD', lines: [{ productId: product.id, quantity: 2, unitPriceMinor: 2500 }] })
        .expect(201);
    }

    // Tenant B : enregistré seul (sert au test de cloisonnement).
    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Fin Co B', name: 'Bob', phone: '+243786100002', password: 'motdepasse123' })
      .expect(201);
    tokenB = regB.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Crédit — scoring & demandes', () => {
    it('GET /credit-scoring/score renvoie un score déterministe explicable', async () => {
      const body = (await request(app.getHttpServer())
        .get('/credit-scoring/score')
        .set(authA())
        .expect(200)).body;
      expect(typeof body.score).toBe('number');
      expect(body.score).toBeGreaterThanOrEqual(0);
      expect(body.score).toBeLessThanOrEqual(1000);
      expect(['A', 'B', 'C', 'D', 'E']).toContain(body.grade);
      expect(['low', 'medium', 'high']).toContain(body.riskBand);
      expect(Array.isArray(body.factors)).toBe(true);
      expect(body.factors.length).toBe(5);
      expect(body.currency).toBe('USD');
    });

    it('POST /credit-scoring/applications crée une demande avec décision', async () => {
      const body = (await request(app.getHttpServer())
        .post('/credit-scoring/applications')
        .set(authA())
        .send({ requestedAmountMinor: 1000, currency: 'USD' })
        .expect(201)).body;
      expect(['APPROVED', 'REJECTED']).toContain(body.status);
      expect(typeof body.score).toBe('number');
      expect(typeof body.maxLoanMinor).toBe('number');
      expect(body.tenantId).toBeDefined();
    });

    it('GET /credit-scoring/applications liste les demandes du tenant', async () => {
      const body = (await request(app.getHttpServer())
        .get('/credit-scoring/applications')
        .set(authA())
        .expect(200)).body;
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Assurance — catalogue, devis, souscription', () => {
    it('GET /insurance/products renvoie un catalogue non vide', async () => {
      const body = (await request(app.getHttpServer())
        .get('/insurance/products')
        .set(authA())
        .expect(200)).body;
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
      expect(body[0].code).toBeDefined();
      expect(body[0].coverageType).toBeDefined();
    });

    it('POST /insurance/quote calcule une prime déterministe', async () => {
      const body = (await request(app.getHttpServer())
        .post('/insurance/quote')
        .set(authA())
        .send({ productCode: 'THEFT-USD', insuredAmountMinor: 1_000_000, termDays: 365 })
        .expect(201)).body;
      expect(typeof body.premiumMinor).toBe('number');
      expect(body.premiumMinor).toBeGreaterThan(0);
      expect(['low', 'medium', 'high']).toContain(body.riskBand);
    });

    it('POST /insurance/policies souscrit une police ACTIVE à prime figée', async () => {
      const policy = (await request(app.getHttpServer())
        .post('/insurance/policies')
        .set(authA())
        .send({ productCode: 'STOCK-USD', insuredAmountMinor: 500_000, termDays: 180 })
        .expect(201)).body;
      expect(policy.status).toBe('ACTIVE');
      expect(policy.premiumMinor).toBeGreaterThan(0);
      expect(policy.id).toBeDefined();

      const list = (await request(app.getHttpServer())
        .get('/insurance/policies')
        .set(authA())
        .expect(200)).body;
      expect(list.find((p: any) => p.id === policy.id)).toBeDefined();
    });
  });

  describe('Référentiel multi-pays / multi-devises', () => {
    it('GET /reference/countries renvoie les profils pays', async () => {
      const body = (await request(app.getHttpServer())
        .get('/reference/countries')
        .set(authA())
        .expect(200)).body;
      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
      expect(body.map((c: any) => c.code)).toContain('CD');
    });

    it('GET /reference/fx?from=USD&to=XOF renvoie un rateMicro', async () => {
      const body = (await request(app.getHttpServer())
        .get('/reference/fx')
        .query({ from: 'USD', to: 'XOF' })
        .set(authA())
        .expect(200)).body;
      expect(body.from).toBe('USD');
      expect(body.to).toBe('XOF');
      expect(Number.isInteger(body.rateMicro)).toBe(true);
      expect(body.rateMicro).toBeGreaterThan(0);
    });
  });

  describe('Cloisonnement multi-tenant', () => {
    it('un tenant ne voit jamais les demandes/polices d\'un autre', async () => {
      // Tenant B souscrit une police et crée une demande qui lui sont propres.
      await request(app.getHttpServer())
        .post('/insurance/policies')
        .set(authB())
        .send({ productCode: 'THEFT-USD', insuredAmountMinor: 200_000, termDays: 90 })
        .expect(201);
      await request(app.getHttpServer())
        .post('/credit-scoring/applications')
        .set(authB())
        .send({ requestedAmountMinor: 500, currency: 'USD' })
        .expect(201);

      // B ne voit que ses propres données.
      const bPolicies = (await request(app.getHttpServer())
        .get('/insurance/policies')
        .set(authB())
        .expect(200)).body;
      const bApplications = (await request(app.getHttpServer())
        .get('/credit-scoring/applications')
        .set(authB())
        .expect(200)).body;
      expect(bPolicies.length).toBe(1);
      expect(bApplications.length).toBe(1);

      // A ne voit pas les données de B (et inversement).
      const aPolicies = (await request(app.getHttpServer())
        .get('/insurance/policies')
        .set(authA())
        .expect(200)).body;
      const aPolicyIds = aPolicies.map((p: any) => p.id);
      const bPolicyIds = bPolicies.map((p: any) => p.id);
      for (const id of bPolicyIds) {
        expect(aPolicyIds).not.toContain(id);
      }
    });
  });
});
