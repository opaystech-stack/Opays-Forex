import 'reflect-metadata';

// Environment MUST be set BEFORE importing AppModule.
process.env.NODE_ENV = 'test';
process.env.OIP_API_KEY = 'test-oip-api-key-execute';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { TenantEntity } from '../src/auth/tenant.entity';
import { ProductsService } from '../src/products/products.service';
import { SalesService } from '../src/sales/sales.service';
import { StockService } from '../src/stock/stock.service';

const OIP_KEY = process.env.OIP_API_KEY;

/**
 * Test d'intégration du dispatcher sémantique OIP (POST /api/oip/execute, ADR-012 §3).
 *
 * Démarre une VRAIE instance NestJS et prouve que :
 *  - l'authentification par clé `OIP_API_KEY` est requise (401 sinon) ;
 *  - OIP peut exécuter des opérations métier (customer.create, invoice.create, stock.read...) ;
 *  - les garde-fous ADR-012 §5 bloquent les opérations inconnues et les rôles interdits ;
 *  - le cloisonnement tenant est respecté (tenant inexistant/suspendu ⇒ rejected).
 */
describe('OIP — Semantic Execute (ADR-012) intégration', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let tenants: Repository<TenantEntity>;
  let products: ProductsService;
  let sales: SalesService;
  let stock: StockService;

  const tenantId = 'tenant-oip-execute';
  let productId: string;
  let saleId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    dataSource = moduleRef.get(DataSource);
    tenants = dataSource.getRepository(TenantEntity);
    products = moduleRef.get(ProductsService);
    sales = moduleRef.get(SalesService);
    stock = moduleRef.get(StockService);

    // Fixture : tenant actif + produit + stock IN + vente (pour invoice.create).
    await tenants.save({ id: tenantId, name: 'Tenant OIP Execute', status: 'ACTIVE' });
    const product = await products.create(tenantId, {
      name: 'Produit OIP',
      sellingPriceMinor: 5000,
      currency: 'USD',
    });
    productId = product.id;

    await stock.recordMovement(tenantId, {
      productId,
      type: 'IN',
      quantity: 100,
      unitCostMinor: 2000,
      reason: 'Initial fixture',
    });

    const sale = await sales.create(tenantId, {
      currency: 'USD',
      lines: [{ productId, quantity: 2, unitPriceMinor: 5000 }],
    });
    saleId = sale.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const execute = (body: object, key = OIP_KEY) =>
    request(server()).post('/api/oip/execute').set('x-oip-api-key', key ?? '').send(body);

  describe('Authentification par clé OIP (ADR-012 §5)', () => {
    it('renvoie 401 sans clé API OIP', async () => {
      await request(server()).post('/api/oip/execute').send({ entity: 'customer', operation: 'read' }).expect(401);
    });

    it('renvoie 401 avec une clé API OIP invalide', async () => {
      await execute({ entity: 'customer', operation: 'read' }, 'mauvaise-cle').expect(401);
    });
  });

  describe('Exécutions réussies via le dispatcher', () => {
    it('customer.create : crée un client et retourne completed', async () => {
      const res = await execute({
        entity: 'customer',
        operation: 'create',
        actorId: tenantId,
        payload: { name: 'Alice OIP', phone: '+24300000001' },
      }).expect(201);

      expect(res.body.status).toBe('completed');
      expect(res.body.result).toMatchObject({ name: 'Alice OIP', tenantId });
    });

    it('customer.read : liste les clients du tenant', async () => {
      const res = await execute({
        entity: 'customer',
        operation: 'read',
        actorId: tenantId,
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('completed');
      expect(Array.isArray(res.body.result)).toBe(true);
      expect(res.body.result.length).toBeGreaterThanOrEqual(1);
    });

    it('invoice.create : génère une facture depuis une vente existante', async () => {
      const res = await execute({
        entity: 'invoice',
        operation: 'create',
        actorId: tenantId,
        payload: { saleId },
      }).expect(201);

      expect(res.body.status).toBe('completed');
      expect(res.body.result).toMatchObject({ tenantId, saleId });
      expect(res.body.result.number).toMatch(/^INV-\d{4}-\d{6}$/);
    });

    it('stock.create_movement : enregistre une entrée de stock', async () => {
      const res = await execute({
        entity: 'stock',
        operation: 'create_movement',
        actorId: tenantId,
        payload: { productId, type: 'IN', quantity: 10, unitCostMinor: 1500 },
      }).expect(201);

      expect(res.body.status).toBe('completed');
      expect(res.body.result).toMatchObject({ productId, tenantId, type: 'IN', quantity: 10 });
    });

    it('stock.read : retourne le résumé de stock du produit', async () => {
      const res = await execute({
        entity: 'stock',
        operation: 'read',
        actorId: tenantId,
        payload: { productId },
      }).expect(201);

      expect(res.body.status).toBe('completed');
      expect(res.body.result).toMatchObject({ productId });
      expect(typeof res.body.result.quantity).toBe('number');
    });
  });

  describe('Garde-fous ADR-012 §5', () => {
    it('rejected UNKNOWN_ENTITY si entité non déclarée', async () => {
      const res = await execute({
        entity: 'unknown',
        operation: 'read',
        actorId: tenantId,
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('UNKNOWN_ENTITY');
    });

    it('rejected UNKNOWN_OPERATION si opération non déclarée', async () => {
      const res = await execute({
        entity: 'invoice',
        operation: 'delete',
        actorId: tenantId,
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('UNKNOWN_OPERATION');
    });

    it('rejected FORBIDDEN_ROLE si actorRole non autorisé', async () => {
      const res = await execute({
        entity: 'invoice',
        operation: 'create',
        actorId: tenantId,
        actorRole: 'MAGASINIER',
        payload: { saleId },
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
    });

    it('rejected MISSING_ACTOR si actorId absent', async () => {
      const res = await execute({
        entity: 'customer',
        operation: 'read',
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('MISSING_ACTOR');
    });

    it('rejected UNKNOWN_TENANT si actorId inexistant', async () => {
      const res = await execute({
        entity: 'customer',
        operation: 'read',
        actorId: 'tenant-inexistant',
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('UNKNOWN_TENANT');
    });

    it('rejected TENANT_SUSPENDED si tenant suspendu', async () => {
      const suspendedId = 'tenant-suspended-oip';
      await tenants.save({ id: suspendedId, name: 'Suspended', status: 'SUSPENDED' });

      const res = await execute({
        entity: 'customer',
        operation: 'read',
        actorId: suspendedId,
        payload: {},
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('TENANT_SUSPENDED');
    });

    it('rejected BAD_REQUEST si payload métier invalide', async () => {
      const res = await execute({
        entity: 'stock',
        operation: 'create_movement',
        actorId: tenantId,
        payload: { productId, type: 'OUT', quantity: 9999 },
      }).expect(201);

      expect(res.body.status).toBe('rejected');
      expect(res.body.error.code).toBe('BAD_REQUEST');
    });
  });
});
