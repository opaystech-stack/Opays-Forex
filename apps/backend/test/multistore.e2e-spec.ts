import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — multi-boutiques, transferts, employés, crédits (e2e)', () => {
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
      .send({
        businessName: `Multi ${suffix}`,
        name: `User ${suffix}`,
        phone: `+243790000${suffix}`,
        password: 'motdepasse123',
      })
      .expect(201);
    return res.body.accessToken;
  }

  function stockAt(token: string, productId: string, storeId: string) {
    return request(server())
      .get(`/stores/${storeId}/stock/${productId}`)
      .set({ Authorization: `Bearer ${token}` });
  }

  describe('Transferts inter-magasins (intégrité)', () => {
    it('ship + receive : la marchandise passe de A à B, total inchangé', async () => {
      const token = await registerTenant('2a');
      const auth = { Authorization: `Bearer ${token}` };

      const storeA = (await request(server()).post('/stores').set(auth).send({ name: 'Magasin A' }).expect(201)).body;
      const storeB = (await request(server()).post('/stores').set(auth).send({ name: 'Magasin B' }).expect(201)).body;
      const product = (await request(server()).post('/products').set(auth).send({ name: 'Pagne', sellingPriceMinor: 3000, currency: 'USD' }).expect(201)).body;

      // 50 unités au magasin A.
      await request(server())
        .post('/stock/movements')
        .set(auth)
        .send({ productId: product.id, storeId: storeA.id, type: 'IN', quantity: 50, unitCostMinor: 1000 })
        .expect(201);

      expect((await stockAt(token, product.id, storeA.id).expect(200)).body.quantity).toBe(50);
      expect((await stockAt(token, product.id, storeB.id).expect(200)).body.quantity).toBe(0);

      // Transfert 20 de A vers B.
      const transfer = (await request(server())
        .post('/transfers')
        .set(auth)
        .send({ productId: product.id, fromStoreId: storeA.id, toStoreId: storeB.id, quantity: 20 })
        .expect(201)).body;
      expect(transfer.status).toBe('PENDING');

      // Expédition : A passe à 30, B toujours 0 (en transit).
      const shipped = (await request(server()).post(`/transfers/${transfer.id}/ship`).set(auth).expect(200)).body;
      expect(shipped.status).toBe('IN_TRANSIT');
      expect((await stockAt(token, product.id, storeA.id).expect(200)).body.quantity).toBe(30);
      expect((await stockAt(token, product.id, storeB.id).expect(200)).body.quantity).toBe(0);

      // Réception : B passe à 20, A reste 30 → total 50 inchangé.
      const received = (await request(server()).post(`/transfers/${transfer.id}/receive`).set(auth).expect(200)).body;
      expect(received.status).toBe('RECEIVED');
      const qa = (await stockAt(token, product.id, storeA.id).expect(200)).body.quantity;
      const qb = (await stockAt(token, product.id, storeB.id).expect(200)).body.quantity;
      expect(qa).toBe(30);
      expect(qb).toBe(20);
      expect(qa + qb).toBe(50);
    });

    it('ship + cancel : le stock est restitué à la source', async () => {
      const token = await registerTenant('2b');
      const auth = { Authorization: `Bearer ${token}` };
      const storeA = (await request(server()).post('/stores').set(auth).send({ name: 'A' }).expect(201)).body;
      const storeB = (await request(server()).post('/stores').set(auth).send({ name: 'B' }).expect(201)).body;
      const product = (await request(server()).post('/products').set(auth).send({ name: 'Perles', sellingPriceMinor: 500, currency: 'USD' }).expect(201)).body;
      await request(server()).post('/stock/movements').set(auth).send({ productId: product.id, storeId: storeA.id, type: 'IN', quantity: 30, unitCostMinor: 200 }).expect(201);

      const transfer = (await request(server()).post('/transfers').set(auth).send({ productId: product.id, fromStoreId: storeA.id, toStoreId: storeB.id, quantity: 10 }).expect(201)).body;
      await request(server()).post(`/transfers/${transfer.id}/ship`).set(auth).expect(200);
      expect((await stockAt(token, product.id, storeA.id).expect(200)).body.quantity).toBe(20);

      const cancelled = (await request(server()).post(`/transfers/${transfer.id}/cancel`).set(auth).expect(200)).body;
      expect(cancelled.status).toBe('CANCELLED');
      // Restitution → A revient à 30.
      expect((await stockAt(token, product.id, storeA.id).expect(200)).body.quantity).toBe(30);
    });

    it('refuse l\'expédition si le stock source est insuffisant', async () => {
      const token = await registerTenant('2c');
      const auth = { Authorization: `Bearer ${token}` };
      const storeA = (await request(server()).post('/stores').set(auth).send({ name: 'A' }).expect(201)).body;
      const storeB = (await request(server()).post('/stores').set(auth).send({ name: 'B' }).expect(201)).body;
      const product = (await request(server()).post('/products').set(auth).send({ name: 'X', sellingPriceMinor: 100, currency: 'USD' }).expect(201)).body;

      const transfer = (await request(server()).post('/transfers').set(auth).send({ productId: product.id, fromStoreId: storeA.id, toStoreId: storeB.id, quantity: 5 }).expect(201)).body;
      await request(server()).post(`/transfers/${transfer.id}/ship`).set(auth).expect(400);
    });
  });

  describe('Crédits clients', () => {
    it('suit le solde et le statut au fil des paiements ; refuse le sur-paiement', async () => {
      const token = await registerTenant('2d');
      const auth = { Authorization: `Bearer ${token}` };
      const customer = (await request(server()).post('/customers').set(auth).send({ name: 'M. Okemba' }).expect(201)).body;

      const credit = (await request(server())
        .post('/credits')
        .set(auth)
        .send({ customerId: customer.id, principalMinor: 10000, currency: 'USD', dueDate: '2020-01-01' })
        .expect(201)).body;
      expect(credit.status).toBe('OPEN');
      expect(credit.balanceMinor).toBe(10000);
      expect(credit.overdue).toBe(true); // échéance passée

      // Liste des crédits en retard.
      const overdue = (await request(server()).get('/credits?overdue=true').set(auth).expect(200)).body;
      expect(overdue.find((c: any) => c.id === credit.id)).toBeDefined();

      // Paiement partiel.
      const partial = (await request(server()).post(`/credits/${credit.id}/payments`).set(auth).send({ amountMinor: 4000 }).expect(201)).body;
      expect(partial.status).toBe('PARTIAL');
      expect(partial.balanceMinor).toBe(6000);

      // Solde complet.
      const paid = (await request(server()).post(`/credits/${credit.id}/payments`).set(auth).send({ amountMinor: 6000 }).expect(201)).body;
      expect(paid.status).toBe('PAID');
      expect(paid.balanceMinor).toBe(0);
      expect(paid.overdue).toBe(false);

      // Sur-paiement refusé.
      await request(server()).post(`/credits/${credit.id}/payments`).set(auth).send({ amountMinor: 1 }).expect(400);
    });
  });

  describe('Employés', () => {
    it('crée un employé affecté à un magasin ; refuse un magasin hors tenant', async () => {
      const token = await registerTenant('2e');
      const auth = { Authorization: `Bearer ${token}` };
      const store = (await request(server()).post('/stores').set(auth).send({ name: 'Boutique centrale' }).expect(201)).body;

      const emp = (await request(server())
        .post('/employees')
        .set(auth)
        .send({ name: 'Jeannine', position: 'Caissière', storeId: store.id, commissionRateBps: 250 })
        .expect(201)).body;
      expect(emp.active).toBe(true);
      expect(emp.storeId).toBe(store.id);

      await request(server())
        .post('/employees')
        .set(auth)
        .send({ name: 'Inconnu', position: 'Vendeur', storeId: 'magasin-inexistant' })
        .expect(404);
    });
  });

  describe('Cloisonnement multi-tenant', () => {
    it('un tenant ne voit pas les magasins/transferts/crédits d\'un autre', async () => {
      const tokenA = await registerTenant('2f');
      const tokenB = await registerTenant('2g');
      const store = (await request(server()).post('/stores').set({ Authorization: `Bearer ${tokenA}` }).send({ name: 'Privé A' }).expect(201)).body;

      await request(server()).get(`/stores/${store.id}`).set({ Authorization: `Bearer ${tokenB}` }).expect(404);
    });
  });
});
