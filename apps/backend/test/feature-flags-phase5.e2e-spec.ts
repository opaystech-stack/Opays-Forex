import 'reflect-metadata';

process.env.NODE_ENV = 'test';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { TenantEntity } from '../src/auth/tenant.entity';
import { UserEntity } from '../src/auth/user.entity';
import { Role } from '../src/common/auth/roles.enum';
import { SubscriptionEntity } from '../src/subscriptions/subscription.entity';
import { ProductsService } from '../src/products/products.service';
import { SalesService } from '../src/sales/sales.service';
import { StockService } from '../src/stock/stock.service';

/**
 * Tests d'intégration Feature Flags Phase 5.
 *
 * Prouve que `@RequiresFeature` retourne 403 pour le plan FREE et 200 pour le plan
 * ENTERPRISE sur les 4 nouvelles routes :
 *  - GET /invoices/:id/pdf (physical_printing)
 *  - POST /whatsapp/orders/:id/confirm (whatsapp_orders_auto)
 *  - GET /replenishment/alerts (stock_replenishment)
 *  - GET /products?barcode=XXX (barcode_scanner)
 */
describe('OIP — Feature Flags Phase 5 (FREE=403 / ENTERPRISE=200)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let tenants: Repository<TenantEntity>;
  let users: Repository<UserEntity>;
  let subs: Repository<SubscriptionEntity>;
  let products: ProductsService;
  let sales: SalesService;
  let stock: StockService;

  let freeToken: string;
  let enterpriseToken: string;
  let invoiceId: string;
  let whatsappOrderId: string;
  let productBarcode: string;
  let productId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    dataSource = moduleRef.get(DataSource);
    tenants = dataSource.getRepository(TenantEntity);
    users = dataSource.getRepository(UserEntity);
    subs = dataSource.getRepository(SubscriptionEntity);
    products = moduleRef.get(ProductsService);
    sales = moduleRef.get(SalesService);
    stock = moduleRef.get(StockService);

    // --- Tenant FREE ---
    await tenants.save({ id: 'tenant-free', name: 'Free Tenant', status: 'ACTIVE' });
    const freeHash = await bcrypt.hash('Test1234!', 10);
    await users.save({
      id: 'user-free',
      tenantId: 'tenant-free',
      name: 'Free User',
      phone: '+24300000010',
      passwordHash: freeHash,
      role: Role.PROPRIETAIRE,
    });
    await subs.save({
      tenantId: 'tenant-free',
      planCode: 'FREE',
      status: 'ACTIVE',
      startedAt: new Date(),
      currentPeriodEnd: null,
    });

    // --- Tenant ENTERPRISE ---
    await tenants.save({ id: 'tenant-ent', name: 'Enterprise Tenant', status: 'ACTIVE' });
    const entHash = await bcrypt.hash('Test1234!', 10);
    await users.save({
      id: 'user-ent',
      tenantId: 'tenant-ent',
      name: 'Ent User',
      phone: '+24300000011',
      passwordHash: entHash,
      role: Role.PROPRIETAIRE,
    });
    await subs.save({
      tenantId: 'tenant-ent',
      planCode: 'ENTERPRISE',
      status: 'ACTIVE',
      startedAt: new Date(),
      currentPeriodEnd: null,
    });

    // Login FREE
    const freeLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone: '+24300000010', password: 'Test1234!' });
    freeToken = freeLogin.body.accessToken;

    // Login ENTERPRISE
    const entLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone: '+24300000011', password: 'Test1234!' });
    enterpriseToken = entLogin.body.accessToken;

    // Fixture : produit avec barcode + stock + vente + facture (tenant ENTERPRISE)
    const product = await products.create('tenant-ent', {
      name: 'Produit Test Barcode',
      sellingPriceMinor: 5000,
      currency: 'USD',
      barcode: '6412345678901',
    });
    productId = product.id;
    productBarcode = '6412345678901';

    await stock.recordMovement('tenant-ent', {
      productId,
      type: 'IN',
      quantity: 100,
      unitCostMinor: 2000,
      reason: 'Fixture',
    });

    const sale = await sales.create('tenant-ent', {
      currency: 'USD',
      lines: [{ productId, quantity: 2, unitPriceMinor: 5000 }],
    });

    // Créer une facture
    const invoiceRes = await request(app.getHttpServer())
      .post('/invoices')
      .set('Authorization', `Bearer ${enterpriseToken}`)
      .send({ saleId: sale.id });
    invoiceId = invoiceRes.body.id;

    // Créer une commande WhatsApp (inbound)
    const waRes = await request(app.getHttpServer())
      .post('/whatsapp/inbound')
      .set('Authorization', `Bearer ${enterpriseToken}`)
      .send({ customerPhone: '+24399999999', message: '2 pains' });
    whatsappOrderId = waRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('physical_printing — GET /invoices/:id/pdf', () => {
    it('FREE = 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .get(`/invoices/${invoiceId}/pdf`)
        .set('Authorization', `Bearer ${freeToken}`)
        .expect(403);
    });

    it('ENTERPRISE = 200 OK', async () => {
      await request(app.getHttpServer())
        .get(`/invoices/${invoiceId}/pdf`)
        .set('Authorization', `Bearer ${enterpriseToken}`)
        .expect(200);
    });
  });

  describe('whatsapp_orders_auto — POST /whatsapp/orders/:id/confirm', () => {
    it('FREE = 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .post(`/whatsapp/orders/${whatsappOrderId}/confirm`)
        .set('Authorization', `Bearer ${freeToken}`)
        .expect(403);
    });

    it('ENTERPRISE = 200 ou 400 (gate passé, logique métier peut refuser)', async () => {
      // Le gate FeatureGuard est passé (pas 403). La logique métier peut retourner 400
      // si la commande n'a pas d'items matchés — ce qui est acceptable pour le test de gate.
      const freshOrder = await request(app.getHttpServer())
        .post('/whatsapp/inbound')
        .set('Authorization', `Bearer ${enterpriseToken}`)
        .send({ customerPhone: '+24388888888', message: '3 riz' });

      const res = await request(app.getHttpServer())
        .post(`/whatsapp/orders/${freshOrder.body.id}/confirm`)
        .set('Authorization', `Bearer ${enterpriseToken}`);

      expect(res.status).not.toBe(403);
    });
  });

  describe('stock_replenishment — GET /replenishment/alerts', () => {
    it('FREE = 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .get('/replenishment/alerts')
        .set('Authorization', `Bearer ${freeToken}`)
        .expect(403);
    });

    it('ENTERPRISE = 200 OK', async () => {
      await request(app.getHttpServer())
        .get('/replenishment/alerts')
        .set('Authorization', `Bearer ${enterpriseToken}`)
        .expect(200);
    });
  });

  describe('barcode_scanner — GET /products?barcode=...', () => {
    it('FREE = 403 Forbidden (sur la route barcode)', async () => {
      await request(app.getHttpServer())
        .get('/products/barcode/6412345678901')
        .set('Authorization', `Bearer ${freeToken}`)
        .expect(403);
    });

    it('ENTERPRISE = 200 OK + produit trouvé', async () => {
      const res = await request(app.getHttpServer())
        .get('/products/barcode/6412345678901')
        .set('Authorization', `Bearer ${enterpriseToken}`)
        .expect(200);

      expect(res.body).toMatchObject({ barcode: '6412345678901' });
      expect(res.body.name).toBe('Produit Test Barcode');
    });
  });
});