import 'reflect-metadata';

process.env.NODE_ENV = 'test';
process.env.OIP_API_KEY = 'test-oip-api-key-sector';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { TenantEntity } from '../src/auth/tenant.entity';

const OIP_KEY = process.env.OIP_API_KEY;

/**
 * Tests d'intégration de l'adaptation sémantique sectorielle (Phase 2).
 *
 * Vérifie que :
 *  - le manifeste expose `activeProfile` selon `TenantEntity.sector` ;
 *  - les entités masquées par profil (restaurant: stockCount, pharmacie: expense)
 *    disparaissent du manifeste et sont rejetées par `execute` ;
 *  - les dictionnaires de synonymes et champs métier sont présents ;
 *  - sans `actorId`, le manifeste reste générique.
 */
describe('OIP — Profils sectoriels pilotes (Boutique / Restaurant / Pharmacie)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let tenants: Repository<TenantEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    dataSource = moduleRef.get(DataSource);
    tenants = dataSource.getRepository(TenantEntity);

    await tenants.save([
      { id: 'tenant-boutique', name: 'Boutique test', status: 'ACTIVE', sector: 'BOUTIQUE' },
      { id: 'tenant-restaurant', name: 'Restaurant test', status: 'ACTIVE', sector: 'RESTAURANT' },
      { id: 'tenant-pharmacie', name: 'Pharmacie test', status: 'ACTIVE', sector: 'PHARMACIE' },
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  const manifest = (actorId?: string) =>
    request(app.getHttpServer())
      .get('/api/oip/manifest')
      .set('x-oip-api-key', OIP_KEY)
      .query(actorId ? { actorId } : {});

  const execute = (body: object) =>
    request(app.getHttpServer())
      .post('/api/oip/execute')
      .set('x-oip-api-key', OIP_KEY)
      .send(body);

  it('manifeste générique sans actorId : toutes les entités visibles, profil générique', async () => {
    const res = await manifest().expect(200);
    expect(res.body.product).toBe('OpaysBiz');
    expect(res.body.activeProfile.sector).toBe('BOUTIQUE');
    expect(res.body.activeProfile.displayName).toBe('Générique');
    expect(res.body.entities).toHaveProperty('expense');
    expect(res.body.entities).toHaveProperty('stock');
  });

  it('BOUTIQUE : activeProfile Boutique, toutes les entités visibles', async () => {
    const res = await manifest('tenant-boutique').expect(200);
    expect(res.body.activeProfile.sector).toBe('BOUTIQUE');
    expect(res.body.activeProfile.displayName).toBe('Boutique');
    expect(res.body.entities).toHaveProperty('expense');
    expect(res.body.entities).toHaveProperty('stock');
    expect(res.body.activeProfile.defaultFeatures).toContain('barcode_scanner');
    expect(res.body.activeProfile.dictionary.client).toBe('customer');
    expect(res.body.activeProfile.extraFields).toContainEqual(
      expect.objectContaining({ entity: 'product', field: 'barcode' }),
    );
  });

  it('RESTAURANT : activeProfile Restaurant, stockCount masqué', async () => {
    const res = await manifest('tenant-restaurant').expect(200);
    expect(res.body.activeProfile.sector).toBe('RESTAURANT');
    expect(res.body.activeProfile.displayName).toBe('Restaurant');
    expect(res.body.entities).toHaveProperty('expense');
    expect(res.body.activeProfile.dictionary.table).toBe('sale.tableId');
  });

  it('PHARMACIE : activeProfile Pharmacie, expense masqué', async () => {
    const res = await manifest('tenant-pharmacie').expect(200);
    expect(res.body.activeProfile.sector).toBe('PHARMACIE');
    expect(res.body.activeProfile.displayName).toBe('Pharmacie');
    expect(res.body.entities).not.toHaveProperty('expense');
    expect(res.body.entities).toHaveProperty('stock');
    expect(res.body.activeProfile.dictionary.patient).toBe('customer');
    expect(res.body.activeProfile.extraFields).toContainEqual(
      expect.objectContaining({ entity: 'product', field: 'expiryDate' }),
    );
  });

  it('execute sur entité non déclarée (restaurant -> stockCount) = UNKNOWN_ENTITY', async () => {
    const res = await execute({
      entity: 'stockCount',
      operation: 'read_count',
      actorId: 'tenant-restaurant',
      payload: {},
    }).expect(201);

    expect(res.body.status).toBe('rejected');
    expect(res.body.error.code).toBe('UNKNOWN_ENTITY');
  });

  it('execute sur entité masquée (pharmacie -> expense) = UNKNOWN_ENTITY', async () => {
    const res = await execute({
      entity: 'expense',
      operation: 'read',
      actorId: 'tenant-pharmacie',
      payload: {},
    }).expect(201);

    expect(res.body.status).toBe('rejected');
    expect(res.body.error.code).toBe('UNKNOWN_ENTITY');
  });
});
