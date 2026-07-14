import 'reflect-metadata';

// Environment MUST be set BEFORE importing AppModule : auth.constants.ts reads
// NODE_ENV at module-load time and throws in production if JWT secrets are absent.
process.env.NODE_ENV = 'test';
process.env.OIP_API_KEY = 'test-oip-api-key-123';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

const OIP_KEY = process.env.OIP_API_KEY;

/**
 * Test d'intégration du branchement sémantique OIP (ADR-012).
 *
 * Démarre une VRAIE instance NestJS (AppModule compilé) et prouve que :
 *  - `GET /api/oip/manifest` est servi (200) et renvoie le contrat ADR-012 ;
 *  - l'authentification par clé `OIP_API_KEY` (header `x-oip-api-key`) est requise (401 sinon) ;
 *  - les garde-fous ADR-012 §5 sont respectés (delete interdit sur invoice, autorisé sur supplier).
 *
 * Conforme à la règle « tout nouveau endpoint = test d'intégration sur instance réelle ».
 */
describe('OIP — Semantic Manifest (ADR-012) intégration', () => {
  let app: INestApplication;
  const OIP_KEY = 'test-oip-api-key-123';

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

  describe('Authentification par clé OIP (ADR-012 §5)', () => {
    it('renvoie 401 sans clé API OIP', async () => {
      await request(server()).get('/api/oip/manifest').expect(401);
    });

    it('renvoie 401 avec une clé API OIP invalide', async () => {
      await request(server())
        .get('/api/oip/manifest')
        .set('x-oip-api-key', 'mauvaise-cle')
        .expect(401);
    });

    it('renvoie 200 avec la clé API OIP valide', async () => {
      await request(server())
        .get('/api/oip/manifest')
        .set('x-oip-api-key', OIP_KEY)
        .expect(200);
    });
  });

  describe('Contrat du manifeste (ADR-012 §2)', () => {
    let manifest: any;

    beforeAll(async () => {
      const res = await request(server())
        .get('/api/oip/manifest')
        .set('x-oip-api-key', OIP_KEY)
        .expect(200);
      manifest = res.body;
    });

    it('expose product + version + entities', () => {
      expect(manifest.product).toBe('OpaysBiz');
      expect(manifest.version).toBe('1.0.0');
      expect(manifest.entities).toBeDefined();
      expect(typeof manifest.entities).toBe('object');
    });

    it('déclare les 5 entités clés', () => {
      for (const e of ['invoice', 'stock', 'expense', 'customer', 'supplier']) {
        expect(manifest.entities[e]).toBeDefined();
        expect(manifest.entities[e].fields).toBeDefined();
        expect(manifest.entities[e].operations).toBeDefined();
      }
    });

    it('reproduit les rôles RBAC réels de l’entité invoice', () => {
      expect(manifest.entities.invoice.operations.create.roles).toEqual([
        'PROPRIETAIRE', 'GESTIONNAIRE', 'COMPTABLE', 'CAISSIER',
      ]);
      expect(manifest.entities.invoice.operations.read.roles).toEqual([
        'PROPRIETAIRE', 'GESTIONNAIRE', 'COMPTABLE', 'CAISSIER', 'COMMERCIAL',
      ]);
    });

    it('Garde-fou ADR-012 §5 : delete INTERDIT sur invoice (non déclaré)', () => {
      expect(manifest.entities.invoice.operations.delete).toBeUndefined();
    });

    it('Garde-fou ADR-012 §5 : delete AUTORISÉ sur supplier (déclaré)', () => {
      expect(manifest.entities.supplier.operations.delete).toBeDefined();
      expect(manifest.entities.supplier.operations.delete.roles).toEqual([
        'PROPRIETAIRE', 'GESTIONNAIRE',
      ]);
    });

    it('les champs de invoice dérivent de l’entité réelle (types ADR-012)', () => {
      expect(manifest.entities.invoice.fields.totalMinor.type).toBe('integer');
      expect(manifest.entities.invoice.fields.currency.type).toBe('string');
      expect(manifest.entities.invoice.fields.status.type).toBe('enum');
      expect(manifest.entities.invoice.fields.status.values).toContain('paid');
      expect(manifest.entities.invoice.fields.id.readonly).toBe(true);
    });

    it('les catégories de expense sont l’ensemble fermé du produit', () => {
      expect(manifest.entities.expense.fields.category.type).toBe('enum');
      expect(manifest.entities.expense.fields.category.values).toContain('achat_marchandise');
      expect(manifest.entities.expense.operations.validate.roles).toEqual(['COMPTABLE']);
    });
  });
});
