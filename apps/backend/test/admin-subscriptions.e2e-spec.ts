import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ACCESS_SECRET } from '../src/common/auth/auth.constants';

describe('OpaysBiz backend — Espace Admin & Abonnements (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let tenantId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Admin Co', name: 'Patron', phone: '+243787000001', password: 'motdepasse123' })
      .expect(201);
    token = reg.body.accessToken;
    tenantId = reg.body.user.tenantId;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  // Jeton SUPER_ADMIN signé directement (les comptes plateforme ne passent pas par l'inscription).
  const superAdminToken = () =>
    jwt.sign(
      { sub: 'super-1', tenantId: 'opaysbiz-platform', role: 'SUPER_ADMIN', phone: '+243000000000' },
      ACCESS_SECRET,
      { expiresIn: '15m' },
    );
  const superAuth = () => ({ Authorization: `Bearer ${superAdminToken()}` });

  describe('Feature flagging par plan', () => {
    it('plan par défaut ENTERPRISE → route gatée accessible, FREE → 403, retour ENTERPRISE → 200', async () => {
      // Par défaut (ENTERPRISE) : agents IA accessibles.
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(200);

      // Passage en FREE : la fonctionnalité agents IA n'est plus incluse → 403.
      await request(app.getHttpServer())
        .post('/subscription/change')
        .set(auth())
        .send({ planCode: 'FREE' })
        .expect(200);
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(403);

      // Les services financiers (Enterprise) sont aussi bloqués en FREE.
      await request(app.getHttpServer()).get('/credit-scoring/score').set(auth()).expect(403);

      // Retour ENTERPRISE : de nouveau autorisé.
      await request(app.getHttpServer())
        .post('/subscription/change')
        .set(auth())
        .send({ planCode: 'ENTERPRISE' })
        .expect(200);
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(200);
    });

    it('rejette un code de plan inconnu', async () => {
      await request(app.getHttpServer())
        .post('/subscription/change')
        .set(auth())
        .send({ planCode: 'ULTRA' })
        .expect(400);
    });

    it('expose le catalogue et l\'aperçu d\'abonnement (plan + usage)', async () => {
      const plans = (await request(app.getHttpServer())
        .get('/subscription/plans')
        .set(auth())
        .expect(200)).body;
      expect(plans.map((p: any) => p.code)).toEqual(['FREE', 'PRO', 'ENTERPRISE']);

      const overview = (await request(app.getHttpServer())
        .get('/subscription')
        .set(auth())
        .expect(200)).body;
      expect(overview.planCode).toBe('ENTERPRISE');
      expect(overview.usage).toHaveProperty('stores');
      expect(overview.usage).toHaveProperty('users');
      expect(overview.usage.users).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Super Admin / Platform Admin', () => {
    it('liste les tenants et les stats SANS aucune donnée financière', async () => {
      const stats = (await request(app.getHttpServer())
        .get('/platform/stats')
        .set(superAuth())
        .expect(200)).body;
      expect(stats.tenantCount).toBeGreaterThanOrEqual(1);
      expect(stats.planDistribution).toHaveProperty('ENTERPRISE');

      const tenants = (await request(app.getHttpServer())
        .get('/platform/tenants')
        .set(superAuth())
        .expect(200)).body;
      const view = tenants.find((t: any) => t.id === tenantId);
      expect(view).toBeDefined();
      expect(view.planCode).toBe('ENTERPRISE');
      expect(view).toHaveProperty('userCount');
      expect(view).toHaveProperty('storeCount');

      // Invariant de sécurité : aucune donnée financière exposée au Super Admin.
      const serialized = JSON.stringify({ stats, tenants });
      expect(serialized).not.toMatch(/revenue|sales|montant|minor|chiffre|solde/i);
    });

    it('refuse l\'accès aux endpoints plateforme à un non SUPER_ADMIN', async () => {
      await request(app.getHttpServer()).get('/platform/stats').set(auth()).expect(403);
      await request(app.getHttpServer()).get('/platform/tenants').set(auth()).expect(403);
    });

    it('change le plan d\'un tenant puis le suspend/réactive', async () => {
      // Le Super Admin force le plan PRO.
      await request(app.getHttpServer())
        .post(`/platform/tenants/${tenantId}/plan`)
        .set(superAuth())
        .send({ planCode: 'PRO' })
        .expect(200);
      const overviewPro = (await request(app.getHttpServer())
        .get('/subscription')
        .set(auth())
        .expect(200)).body;
      expect(overviewPro.planCode).toBe('PRO');
      // PRO inclut l'assistant mais pas les agents IA.
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(403);

      // Remet ENTERPRISE pour tester la suspension.
      await request(app.getHttpServer())
        .post(`/platform/tenants/${tenantId}/plan`)
        .set(superAuth())
        .send({ planCode: 'ENTERPRISE' })
        .expect(200);
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(200);

      // Suspension : les routes gatées sont bloquées.
      await request(app.getHttpServer())
        .post(`/platform/tenants/${tenantId}/suspend`)
        .set(superAuth())
        .expect(200);
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(403);

      // Réactivation.
      await request(app.getHttpServer())
        .post(`/platform/tenants/${tenantId}/activate`)
        .set(superAuth())
        .expect(200);
      await request(app.getHttpServer()).get('/agents').set(auth()).expect(200);
    });
  });
});
