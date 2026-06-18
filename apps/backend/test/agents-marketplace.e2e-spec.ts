import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — Agents IA & Marketplace B2B (e2e)', () => {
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
      .send({ businessName: `M8 ${suffix}`, name: `U ${suffix}`, phone: `+243788000${suffix}`, password: 'motdepasse123' })
      .expect(201);
    return res.body.accessToken;
  }

  describe('Agents IA', () => {
    it('liste, exécute (réappro) et respecte l\'activation', async () => {
      const token = await registerTenant('8a');
      const auth = { Authorization: `Bearer ${token}` };

      const product = (await request(server())
        .post('/products')
        .set(auth)
        .send({ name: 'Pagne', sellingPriceMinor: 1000, currency: 'USD' })
        .expect(201)).body;
      await request(server()).post('/stock/movements').set(auth)
        .send({ productId: product.id, type: 'IN', quantity: 20, unitCostMinor: 500 }).expect(201);
      await request(server()).post('/sales').set(auth)
        .send({ currency: 'USD', lines: [{ productId: product.id, quantity: 15, unitPriceMinor: 1000 }] }).expect(201);

      const list = (await request(server()).get('/agents').set(auth).expect(200)).body;
      expect(list).toHaveLength(4);
      expect(list.every((a: any) => a.enabled === true)).toBe(true);

      const run = (await request(server()).post('/agents/restock-advisor/run').set(auth).expect(200)).body;
      expect(run.agent).toBe('restock-advisor');
      const rec = run.recommendations.find((r: any) => r.productId === product.id);
      expect(rec).toBeDefined();
      expect(rec.recommendedReorderQty).toBeGreaterThan(0);

      // Désactivation → exécution refusée.
      await request(server()).post('/agents/restock-advisor/toggle').set(auth).send({ enabled: false }).expect(200);
      await request(server()).post('/agents/restock-advisor/run').set(auth).expect(403);
    });

    it('agent commercial identifie les clients inactifs', async () => {
      const token = await registerTenant('8b');
      const auth = { Authorization: `Bearer ${token}` };
      const customer = (await request(server()).post('/customers').set(auth).send({ name: 'Client dormant' }).expect(201)).body;

      const run = (await request(server()).post('/agents/inactive-customers/run').set(auth).expect(200)).body;
      expect(run.inactiveCustomers.find((c: any) => c.id === customer.id)).toBeDefined();
    });
  });

  describe('Marketplace B2B', () => {
    it('cycle complet : offre → parcours inter-tenant → commande → statut', async () => {
      const seller = await registerTenant('8c');
      const buyer = await registerTenant('8d');
      const other = await registerTenant('8e');
      const sAuth = { Authorization: `Bearer ${seller}` };
      const bAuth = { Authorization: `Bearer ${buyer}` };
      const oAuth = { Authorization: `Bearer ${other}` };

      const listing = (await request(server())
        .post('/marketplace/listings')
        .set(sAuth)
        .send({ productName: 'Perles en gros', unitPriceMinor: 200, currency: 'USD', minQuantity: 10 })
        .expect(201)).body;

      // L'acheteur voit l'offre du vendeur (lecture inter-tenant volontaire).
      const browse = (await request(server()).get('/marketplace/listings?excludeOwn=true').set(bAuth).expect(200)).body;
      expect(browse.find((l: any) => l.id === listing.id)).toBeDefined();

      // Quantité sous le minimum → refus.
      await request(server()).post('/marketplace/orders').set(bAuth).send({ listingId: listing.id, quantity: 5 }).expect(400);

      // Commande valide.
      const order = (await request(server()).post('/marketplace/orders').set(bAuth).send({ listingId: listing.id, quantity: 50 }).expect(201)).body;
      expect(order.status).toBe('PLACED');
      expect(order.totalMinor).toBe(10000);

      // Le vendeur ne peut pas commander sa propre offre.
      await request(server()).post('/marketplace/orders').set(sAuth).send({ listingId: listing.id, quantity: 10 }).expect(400);

      // Visibilité : acheteur et vendeur voient la commande, pas un tiers.
      expect((await request(server()).get('/marketplace/orders').set(bAuth).expect(200)).body.find((o: any) => o.id === order.id)).toBeDefined();
      expect((await request(server()).get('/marketplace/orders/received').set(sAuth).expect(200)).body.find((o: any) => o.id === order.id)).toBeDefined();
      expect((await request(server()).get('/marketplace/orders').set(oAuth).expect(200)).body).toHaveLength(0);
      expect((await request(server()).get('/marketplace/orders/received').set(oAuth).expect(200)).body).toHaveLength(0);

      // Seul le vendeur fait évoluer le statut.
      const accepted = (await request(server()).post(`/marketplace/orders/${order.id}/status`).set(sAuth).send({ status: 'ACCEPTED' }).expect(200)).body;
      expect(accepted.status).toBe('ACCEPTED');
      await request(server()).post(`/marketplace/orders/${order.id}/status`).set(bAuth).send({ status: 'SHIPPED' }).expect(404);
    });
  });
});
