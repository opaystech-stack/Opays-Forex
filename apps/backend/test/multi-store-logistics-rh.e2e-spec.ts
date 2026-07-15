import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Role } from '../src/common/auth/roles.enum';
import { UserEntity } from '../src/auth/user.entity';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

/**
 * Tests e2e du cycle de vie d'un transfert de stock inter-boutique
 * et de la sécurité RBAC des endpoints Équipe / RH.
 *
 * Scénario simulé : un commerçant gère 2 boutiques et un entrepôt
 * (import Chine/Dubaï) avec des rôles distincts.
 */
describe('Multi-store logistics & RBAC (e2e)', () => {
  let app: INestApplication;
  let accessToken: string;
  let tenantId: string;
  let productId: string;
  let storeA: string;
  let storeB: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'sqljs',
          autoLoadEntities: true,
          synchronize: true,
          dropSchema: true,
        }),
        AppModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    // Création d'un propriétaire avec son tenant.
    const phone = '+243900000001';
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'ImportExport SARL', name: 'CEO', phone, password: 'password123' })
      .expect(201);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone, password: 'password123' })
      .expect(200);

    accessToken = login.body.accessToken;
    tenantId = login.body.user.tenantId;

    // Création de deux boutiques.
    const createA = await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Boutique Centre-ville', location: 'Kinshasa Gombe' })
      .expect(201);
    storeA = createA.body.id;

    const createB = await request(app.getHttpServer())
      .post('/stores')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Entrepôt Import', location: 'Kinshasa Limété' })
      .expect(201);
    storeB = createB.body.id;

    // Création d'un produit avec stock initial dans l'entrepôt.
    const product = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Paire baskets (import Chine)', sellingPriceMinor: 15000, currency: 'USD', sku: 'CHN-SHOES-001' })
      .expect(201);
    productId = product.body.id;

    await request(app.getHttpServer())
      .post('/stock/movements')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ productId, storeId: storeB, type: 'IN', quantity: 100, unitCostMinor: 8000, reason: 'Réception conteneur Chine' })
      .expect(201);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('1. crée un transfert PENDING entre deux boutiques', async () => {
    const res = await request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ productId, fromStoreId: storeB, toStoreId: storeA, quantity: 20 })
      .expect(201);

    expect(res.body.status).toBe('PENDING');
    expect(res.body.fromStoreId).toBe(storeB);
    expect(res.body.toStoreId).toBe(storeA);
    expect(res.body.quantity).toBe(20);
  });

  it('2. refuse un transfert si source = destination', async () => {
    await request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ productId, fromStoreId: storeA, toStoreId: storeA, quantity: 5 })
      .expect(400);
  });

  it('3. expédition (ship) déduit le stock source et passe en IN_TRANSIT', async () => {
    const transfers = await request(app.getHttpServer())
      .get('/transfers')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const transferId = (transfers.body as Array<{ id: string }>)[0].id;

    await request(app.getHttpServer())
      .post(`/transfers/${transferId}/ship`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const stockB = await request(app.getHttpServer())
      .get(`/stores/${storeB}/stock/${productId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(stockB.body.quantity).toBe(80);

    const detail = await request(app.getHttpServer())
      .get(`/transfers/${transferId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(detail.body.status).toBe('IN_TRANSIT');
    expect(detail.body.unitCostMinor).toBeGreaterThan(0);
  });

  it('4. réception (receive) augmente le stock destination et passe en RECEIVED', async () => {
    const transfers = await request(app.getHttpServer())
      .get('/transfers')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const transferId = (transfers.body as Array<{ id: string }>)[0].id;

    await request(app.getHttpServer())
      .post(`/transfers/${transferId}/receive`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const stockA = await request(app.getHttpServer())
      .get(`/stores/${storeA}/stock/${productId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(stockA.body.quantity).toBe(20);

    const detail = await request(app.getHttpServer())
      .get(`/transfers/${transferId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(detail.body.status).toBe('RECEIVED');
  });

  it('5. inviter, modifier et suspendre un collaborateur', async () => {
    const invite = await request(app.getHttpServer())
      .post('/team/invite')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Jean Logisticien', phone: '+243900000002', role: Role.LOGISTICIEN })
      .expect(201);

    const userId = invite.body.id;
    expect(invite.body.isActive).toBe(true);

    await request(app.getHttpServer())
      .patch(`/team/${userId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Jean Logisticien - BXL' })
      .expect(200);

    const suspended = await request(app.getHttpServer())
      .patch(`/team/${userId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ isActive: false })
      .expect(200);
    expect(suspended.body.isActive).toBe(false);

    const list = await request(app.getHttpServer())
      .get('/team')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const found = (list.body as Array<{ id: string; isActive: boolean; name: string }>).find((u) => u.id === userId);
    expect(found).toBeDefined();
    expect(found!.isActive).toBe(false);
    expect(found!.name).toBe('Jean Logisticien - BXL');
  });

  it('6. un Vendeur ne peut pas inviter de membre ni accéder aux transferts', async () => {
    // Création d'un vendeur directement en base.
    const passwordHash = await bcrypt.hash('password123', 10);
    const userRepo = app.get('UserEntityRepository');
    await userRepo.save(
      userRepo.create({
        id: randomUUID(),
        tenantId,
        name: 'Marie Vendeuse',
        phone: '+243900000003',
        role: Role.CAISSIER,
        passwordHash,
        isActive: true,
      }),
    );

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone: '+243900000003', password: 'password123' })
      .expect(200);
    const vendorToken = login.body.accessToken;

    await request(app.getHttpServer())
      .post('/team/invite')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ name: 'Hacker', phone: '+243900000004', role: Role.CAISSIER })
      .expect(403);

    await request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ productId, fromStoreId: storeB, toStoreId: storeA, quantity: 5 })
      .expect(403);
  });

  it('7. un Logisticien peut créer et expédier un transfert', async () => {
    // Création d'un logisticien.
    const passwordHash = await bcrypt.hash('password123', 10);
    const userRepo = app.get('UserEntityRepository');
    await userRepo.save(
      userRepo.create({
        id: randomUUID(),
        tenantId,
        name: 'Paul Transit',
        phone: '+243900000005',
        role: Role.LOGISTICIEN,
        passwordHash,
        isActive: true,
      }),
    );

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phone: '+243900000005', password: 'password123' })
      .expect(200);
    const logToken = login.body.accessToken;

    // Réapprovisionne l'entrepôt pour le test.
    await request(app.getHttpServer())
      .post('/stock/movements')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ productId, storeId: storeB, type: 'IN', quantity: 10, unitCostMinor: 8000, reason: 'Réappro' })
      .expect(201);

    const transfer = await request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${logToken}`)
      .send({ productId, fromStoreId: storeB, toStoreId: storeA, quantity: 5 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/transfers/${transfer.body.id}/ship`)
      .set('Authorization', `Bearer ${logToken}`)
      .expect(200);
  });
});
