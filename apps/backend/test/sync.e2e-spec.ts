import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('OpaysBiz backend — synchronisation offline-first (e2e)', () => {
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
        businessName: `Sync ${suffix}`,
        name: `User ${suffix}`,
        phone: `+243760000${suffix}`,
        password: 'motdepasse123',
      })
      .expect(201);
    return res.body.accessToken;
  }

  it('push : applique des créations puis est idempotent (conserver les deux)', async () => {
    const token = await registerTenant('1a');
    const auth = { Authorization: `Bearer ${token}` };
    const now = new Date().toISOString();

    const productId = randomUUID();
    const saleId = randomUUID();
    const movementId = randomUUID();

    const changes = [
      {
        entity: 'product',
        id: productId,
        updatedAt: now,
        data: { name: 'Robe wax', sellingPriceMinor: 3000, currency: 'USD' },
      },
      {
        entity: 'stock_movement',
        id: movementId,
        updatedAt: now,
        data: { productId, type: 'IN', quantity: 20, unitCostMinor: 1500 },
      },
      {
        entity: 'sale',
        id: saleId,
        updatedAt: now,
        data: {
          currency: 'USD',
          subtotalMinor: 6000,
          discountMinor: 0,
          totalMinor: 6000,
          lines: [{ productId, quantity: 2, unitPriceMinor: 3000, lineTotalMinor: 6000 }],
        },
      },
    ];

    const first = await request(server()).post('/sync/push').set(auth).send({ changes }).expect(200);
    const statuses = Object.fromEntries(first.body.results.map((r: any) => [r.entity, r.status]));
    expect(statuses.product).toBe('applied');
    expect(statuses.stock_movement).toBe('applied');
    expect(statuses.sale).toBe('applied');

    // Rejouer le même lot → ventes et mouvements ignorés (idempotence).
    const second = await request(server()).post('/sync/push').set(auth).send({ changes }).expect(200);
    const second2 = Object.fromEntries(second.body.results.map((r: any) => [r.entity, r.status]));
    expect(second2.sale).toBe('skipped');
    expect(second2.stock_movement).toBe('skipped');

    // Pull depuis epoch → on récupère les enregistrements (une seule vente, pas de doublon).
    const pull = await request(server()).get('/sync/pull').set(auth).expect(200);
    expect(pull.body.products).toHaveLength(1);
    expect(pull.body.sales.filter((s: any) => s.id === saleId)).toHaveLength(1);
    expect(pull.body.stockMovements).toHaveLength(1);
  });

  it('push : détecte un conflit sur une fiche produit (merge + remontée des champs)', async () => {
    const token = await registerTenant('1b');
    const auth = { Authorization: `Bearer ${token}` };
    const productId = randomUUID();

    await request(server())
      .post('/sync/push')
      .set(auth)
      .send({
        changes: [
          {
            entity: 'product',
            id: productId,
            updatedAt: new Date().toISOString(),
            data: { name: 'Pagne', sellingPriceMinor: 1000, currency: 'USD' },
          },
        ],
      })
      .expect(200);

    // Modification divergente avec un updatedAt antérieur → conflit signalé.
    const old = new Date(Date.now() - 60_000).toISOString();
    const res = await request(server())
      .post('/sync/push')
      .set(auth)
      .send({
        changes: [
          {
            entity: 'product',
            id: productId,
            updatedAt: old,
            data: { name: 'Pagne premium', sellingPriceMinor: 1500, currency: 'USD' },
          },
        ],
      })
      .expect(200);

    const result = res.body.results[0];
    expect(result.status).toBe('conflict');
    expect(result.conflictedFields).toEqual(
      expect.arrayContaining(['name', 'sellingPriceMinor']),
    );
  });

  it('cloisonnement : un tenant ne reçoit pas les données d\'un autre via pull', async () => {
    const tokenA = await registerTenant('1c');
    const tokenB = await registerTenant('1d');
    const productId = randomUUID();

    await request(server())
      .post('/sync/push')
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({
        changes: [
          {
            entity: 'product',
            id: productId,
            updatedAt: new Date().toISOString(),
            data: { name: 'Secret A', sellingPriceMinor: 999, currency: 'USD' },
          },
        ],
      })
      .expect(200);

    const pullB = await request(server())
      .get('/sync/pull')
      .set({ Authorization: `Bearer ${tokenB}` })
      .expect(200);
    expect(pullB.body.products.find((p: any) => p.id === productId)).toBeUndefined();
  });

  it('pull : un curseur futur ne retourne aucun changement', async () => {
    const token = await registerTenant('1e');
    const auth = { Authorization: `Bearer ${token}` };
    await request(server())
      .post('/sync/push')
      .set(auth)
      .send({
        changes: [
          {
            entity: 'customer',
            id: randomUUID(),
            updatedAt: new Date().toISOString(),
            data: { name: 'Client Sync' },
          },
        ],
      })
      .expect(200);

    const future = new Date(Date.now() + 3_600_000).toISOString();
    const pull = await request(server()).get(`/sync/pull?since=${future}`).set(auth).expect(200);
    expect(pull.body.customers).toHaveLength(0);
  });

  it('durcissement : recalcule les totaux d\'une vente falsifiée côté serveur', async () => {
    const token = await registerTenant('1f');
    const auth = { Authorization: `Bearer ${token}` };
    const now = new Date().toISOString();
    const productId = randomUUID();
    const saleId = randomUUID();

    const res = await request(server())
      .post('/sync/push')
      .set(auth)
      .send({
        changes: [
          {
            entity: 'product',
            id: productId,
            updatedAt: now,
            data: { name: 'Sac', sellingPriceMinor: 3000, currency: 'USD' },
          },
          {
            entity: 'sale',
            id: saleId,
            updatedAt: now,
            // Total FALSIFIÉ : le client prétend 1 alors que 2 × 3000 = 6000.
            data: {
              currency: 'USD',
              subtotalMinor: 1,
              discountMinor: 0,
              totalMinor: 1,
              lines: [{ productId, quantity: 2, unitPriceMinor: 3000, lineTotalMinor: 1 }],
            },
          },
        ],
      })
      .expect(200);

    const saleResult = res.body.results.find((r: any) => r.entity === 'sale');
    expect(saleResult.status).toBe('applied');
    expect(saleResult.needsReview).toBe(true); // divergence détectée

    // Le serveur a stocké le montant RECALCULÉ (6000), pas celui du client (1).
    const pull = await request(server()).get('/sync/pull').set(auth).expect(200);
    const sale = pull.body.sales.find((s: any) => s.id === saleId);
    expect(sale.totalMinor).toBe(6000);
    expect(sale.subtotalMinor).toBe(6000);
  });

  it('durcissement : rejette une vente référençant un produit d\'un autre tenant', async () => {
    const tokenA = await registerTenant('1g');
    const tokenB = await registerTenant('1h');
    const foreignProductId = randomUUID();

    // Tenant A crée un produit.
    await request(server())
      .post('/sync/push')
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({
        changes: [
          {
            entity: 'product',
            id: foreignProductId,
            updatedAt: new Date().toISOString(),
            data: { name: 'Produit A', sellingPriceMinor: 5000, currency: 'USD' },
          },
        ],
      })
      .expect(200);

    // Tenant B tente une vente sur le produit du tenant A → rejet.
    const saleId = randomUUID();
    const res = await request(server())
      .post('/sync/push')
      .set({ Authorization: `Bearer ${tokenB}` })
      .send({
        changes: [
          {
            entity: 'sale',
            id: saleId,
            updatedAt: new Date().toISOString(),
            data: {
              currency: 'USD',
              totalMinor: 5000,
              lines: [{ productId: foreignProductId, quantity: 1, unitPriceMinor: 5000 }],
            },
          },
        ],
      })
      .expect(200);

    expect(res.body.results[0].status).toBe('rejected');

    // La vente n'a PAS été créée chez B.
    const pullB = await request(server())
      .get('/sync/pull')
      .set({ Authorization: `Bearer ${tokenB}` })
      .expect(200);
    expect(pullB.body.sales.find((s: any) => s.id === saleId)).toBeUndefined();
  });

  it('durcissement : rejette un mouvement de stock sur un produit hors tenant', async () => {
    const tokenA = await registerTenant('1i');
    const tokenB = await registerTenant('1j');
    const productA = randomUUID();

    await request(server())
      .post('/sync/push')
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({
        changes: [
          {
            entity: 'product',
            id: productA,
            updatedAt: new Date().toISOString(),
            data: { name: 'Stock A', sellingPriceMinor: 1000, currency: 'USD' },
          },
        ],
      })
      .expect(200);

    const movementId = randomUUID();
    const res = await request(server())
      .post('/sync/push')
      .set({ Authorization: `Bearer ${tokenB}` })
      .send({
        changes: [
          {
            entity: 'stock_movement',
            id: movementId,
            updatedAt: new Date().toISOString(),
            data: { productId: productA, type: 'IN', quantity: 9999, unitCostMinor: 0 },
          },
        ],
      })
      .expect(200);

    expect(res.body.results[0].status).toBe('rejected');
  });
});
