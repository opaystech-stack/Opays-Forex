import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/** Parser binaire pour récupérer le PDF brut dans res.body. */
function binaryParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk: string) => {
    data += chunk;
  });
  res.on('end', () => cb(null, Buffer.from(data, 'binary')));
}

describe('OpaysBiz backend — sécurité, multi-tenant & factures (e2e)', () => {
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

  const server = () => app.getHttpServer();

  async function registerTenant(suffix: string) {
    const res = await request(server())
      .post('/auth/register')
      .send({
        businessName: `Entreprise ${suffix}`,
        name: `User ${suffix}`,
        phone: `+24370000${suffix}`,
        password: 'motdepasse123',
      })
      .expect(201);
    return res.body.accessToken as string;
  }

  describe('Authentification', () => {
    it('refuse l\'accès à une route protégée sans token (401)', async () => {
      await request(server()).get('/products').expect(401);
    });

    it('refuse un token invalide (401)', async () => {
      await request(server())
        .get('/products')
        .set('Authorization', 'Bearer faux.jeton.invalide')
        .expect(401);
    });

    it('refuse un mauvais mot de passe (401) et accepte le bon', async () => {
      await request(server())
        .post('/auth/register')
        .send({
          businessName: 'Auth Co',
          name: 'Auth',
          phone: '+243701111111',
          password: 'bonmotdepasse',
        })
        .expect(201);

      await request(server())
        .post('/auth/login')
        .send({ phone: '+243701111111', password: 'mauvais' })
        .expect(401);

      const ok = await request(server())
        .post('/auth/login')
        .send({ phone: '+243701111111', password: 'bonmotdepasse' })
        .expect(200);
      expect(ok.body.accessToken).toBeDefined();
      expect(ok.body.refreshToken).toBeDefined();
    });

    it('rafraîchit un access token via le refresh token', async () => {
      const reg = await request(server())
        .post('/auth/register')
        .send({
          businessName: 'Refresh Co',
          name: 'Refresh',
          phone: '+243702222222',
          password: 'motdepasse123',
        })
        .expect(201);

      const refreshed = await request(server())
        .post('/auth/refresh')
        .send({ refreshToken: reg.body.refreshToken })
        .expect(200);
      expect(refreshed.body.accessToken).toBeDefined();

      // Le nouveau token donne accès à une route protégée.
      await request(server())
        .get('/auth/me')
        .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
        .expect(200);
    });

    it('refuse un numéro déjà enregistré (409)', async () => {
      await request(server())
        .post('/auth/register')
        .send({
          businessName: 'Dup Co',
          name: 'Dup',
          phone: '+243703333333',
          password: 'motdepasse123',
        })
        .expect(201);
      await request(server())
        .post('/auth/register')
        .send({
          businessName: 'Dup Co 2',
          name: 'Dup2',
          phone: '+243703333333',
          password: 'motdepasse123',
        })
        .expect(409);
    });
  });

  describe('Isolation multi-tenant', () => {
    it('un tenant ne peut pas accéder aux ressources d\'un autre tenant', async () => {
      const tokenA = await registerTenant('0aa');
      const tokenB = await registerTenant('0bb');

      // Tenant A crée un produit.
      const prodA = await request(server())
        .post('/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Produit secret A', sellingPriceMinor: 1000, currency: 'USD' })
        .expect(201);
      const productAId = prodA.body.id;

      // Tenant B ne voit pas le produit de A (404, pas de fuite).
      await request(server())
        .get(`/products/${productAId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);

      // La liste de B ne contient pas le produit de A.
      const listB = await request(server())
        .get('/products')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
      expect(listB.body.find((p: any) => p.id === productAId)).toBeUndefined();

      // B ne peut pas enregistrer un mouvement sur le produit de A (404).
      await request(server())
        .post('/stock/movements')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ productId: productAId, type: 'IN', quantity: 5, unitCostMinor: 100 })
        .expect(404);
    });
  });

  describe('Factures PDF', () => {
    it('génère une facture séquentielle et un PDF valide ; cloisonne entre tenants', async () => {
      const tokenA = await registerTenant('0cc');
      const tokenB = await registerTenant('0dd');
      const authA = { Authorization: `Bearer ${tokenA}` };

      // Préparer une vente chez A.
      const prod = await request(server())
        .post('/products')
        .set(authA)
        .send({ name: 'Perles bleues', sellingPriceMinor: 500, currency: 'USD' })
        .expect(201);
      await request(server())
        .post('/stock/movements')
        .set(authA)
        .send({ productId: prod.body.id, type: 'IN', quantity: 100, unitCostMinor: 200 })
        .expect(201);
      const sale = await request(server())
        .post('/sales')
        .set(authA)
        .send({ currency: 'USD', lines: [{ productId: prod.body.id, quantity: 4, unitPriceMinor: 500 }] })
        .expect(201);

      // Créer deux factures → numérotation séquentielle par tenant.
      const inv1 = await request(server())
        .post('/invoices')
        .set(authA)
        .send({ saleId: sale.body.id })
        .expect(201);
      const inv2 = await request(server())
        .post('/invoices')
        .set(authA)
        .send({ saleId: sale.body.id })
        .expect(201);
      expect(inv1.body.number).toMatch(/INV-\d{4}-000001/);
      expect(inv2.body.number).toMatch(/INV-\d{4}-000002/);
      expect(inv1.body.totalMinor).toBe(2000);

      // PDF valide.
      const pdfRes = await request(server())
        .get(`/invoices/${inv1.body.id}/pdf`)
        .set(authA)
        .buffer()
        .parse(binaryParser)
        .expect(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(pdfRes.body.length).toBeGreaterThan(100);
      expect(pdfRes.body.slice(0, 4).toString('latin1')).toBe('%PDF');

      // Tenant B ne peut pas accéder à la facture de A (404).
      await request(server())
        .get(`/invoices/${inv1.body.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
      await request(server())
        .get(`/invoices/${inv1.body.id}/pdf`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
    });
  });
});
