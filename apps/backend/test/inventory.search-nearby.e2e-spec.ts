import 'reflect-metadata';

// Environment MUST be set BEFORE importing AppModule (cf. oip-manifest.e2e-spec).
process.env.NODE_ENV = 'test';
process.env.OIP_API_KEY = 'test-oip-api-key-123';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const OIP_KEY = 'test-oip-api-key-123';

/**
 * Test d'intégration de `POST /api/inventory/search-nearby` (Option C + A).
 *
 * Prouve sur une VRAIE instance NestJS que :
 *  - la route est service-to-service : 401 sans `x-oip-api-key`, 200 avec la clé ;
 *  - le calcul de rayon utilise Haversine en JS pur (Option A) — validé par le
 *    tri par distance et le filtrage du rayon (aucune dépendance SGBD spécifique).
 */
describe('Inventory — search-nearby (OIP service-to-service + Haversine)', () => {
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
  const base = { lat: 0.3, lng: 32.5, radius: 50, query: 'eau' };

  describe('Sécurité service-to-service (Option C)', () => {
    it('renvoie 401 sans clé API OIP', async () => {
      await request(server()).post('/api/inventory/search-nearby').send(base).expect(401);
    });

    it('renvoie 401 avec une clé OIP invalide', async () => {
      await request(server())
        .post('/api/inventory/search-nearby')
        .set('x-oip-api-key', 'mauvaise-cle')
        .send(base)
        .expect(401);
    });

    it('renvoie 400 si lat/lng absents', async () => {
      await request(server())
        .post('/api/inventory/search-nearby')
        .set('x-oip-api-key', OIP_KEY)
        .send({ query: 'eau' })
        .expect(400);
    });

    it('renvoie 200 avec la clé OIP valide', async () => {
      const res = await request(server())
        .post('/api/inventory/search-nearby')
        .set('x-oip-api-key', OIP_KEY)
        .send(base)
        .expect(200);
      expect(res.body.success).toBe(true);
      expect(res.body.intent).toBe('inventory.search_nearby');
      expect(res.body.center).toEqual({ lat: 0.3, lng: 32.5, radiusKm: 50 });
      expect(Array.isArray(res.body.results)).toBe(true);
    });
  });

  describe('Géolocalisation Haversine (Option A)', () => {
    it('respecte le contrat de tri par distance croissante', async () => {
      const res = await request(server())
        .post('/api/inventory/search-nearby')
        .set('x-oip-api-key', OIP_KEY)
        .send(base)
        .expect(200);
      const distances = res.body.results.map((r: any) => r.store.distanceKm);
      const sorted = [...distances].sort((a, b) => a - b);
      expect(distances).toEqual(sorted);
    });

    it('respecte le rayon (aucun résultat au-delà)', async () => {
      const res = await request(server())
        .post('/api/inventory/search-nearby')
        .set('x-oip-api-key', OIP_KEY)
        .send({ ...base, radius: 1 })
        .expect(200);
      for (const r of res.body.results) {
        expect(r.store.distanceKm).toBeLessThanOrEqual(1);
      }
    });
  });
});
