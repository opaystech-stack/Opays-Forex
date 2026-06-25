import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as jwt from 'jsonwebtoken';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ACCESS_SECRET } from '../src/common/auth/auth.constants';

/**
 * Tests d'intégration d'isolation RAG (tâche 11.4 — spec intelligent-stock-rag-ocr).
 *
 * Couvre, de bout en bout via la pile HTTP réelle (gardes globales + `CloisonnementGuard` +
 * `FeatureGuard` + handlers), les exigences :
 *  - R5.5 : échec VÉRIFIABLE pour toute tentative d'accès cross-tenant ou cross-store (403, aucune
 *    donnée retournée), sur les endpoints `POST /rag/ask`, `GET /rag/documents`, `GET /rag/usage`.
 *  - R9.1 / R9.2 : le gating est appliqué CÔTÉ SERVEUR sur chaque endpoint `rag`, indépendamment de
 *    l'état d'affichage du mobile — un client qui se comporterait comme si la fonctionnalité était
 *    « déverrouillée » (en-tête d'indice, requête atteignant l'endpoint) est tout de même refusé.
 *
 * Déterminisme : en environnement de test (`NODE_ENV=test`), `AiModule` câble automatiquement les
 * implémentations MOCK des providers IA (`MockLlmProvider`, `MockVectorStoreProvider`, …). Le
 * Magasin_Vectoriel mock est un singleton in-process qui applique STRICTEMENT le Cloisonnement
 * `(tenantId, storeIds)` lors de la recherche : un `upsert` (import) est ensuite visible par un
 * `similaritySearch` (requête) du MÊME périmètre, et invisible de tout autre périmètre. La
 * récupération est donc reproductible sans modèle réel ni réseau.
 *
 * Le seam d'abonnement existant (`POST /subscription/change`) permet de fixer le plan d'un tenant
 * (Gratuit / Pro / Enterprise) pour exercer le gating serveur.
 */
describe('OpaysBiz backend — isolation RAG (cloisonnement + gating serveur) (e2e)', () => {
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
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  interface Registered {
    token: string;
    tenantId: string;
    userId: string;
  }

  let phoneCounter = 0;
  function nextPhone(): string {
    phoneCounter += 1;
    // Numéros uniques au sein de la suite (format RDC fictif).
    return `+24376${String(100000 + phoneCounter).slice(-6)}`;
  }

  async function registerTenant(label: string): Promise<Registered> {
    const res = await request(server())
      .post('/auth/register')
      .send({
        businessName: `RAG ${label}`,
        name: `Patron ${label}`,
        phone: nextPhone(),
        password: 'motdepasse123',
      })
      .expect(201);
    return {
      token: res.body.accessToken as string,
      tenantId: res.body.user.tenantId as string,
      userId: res.body.user.id as string,
    };
  }

  async function createStore(token: string, name: string): Promise<string> {
    const res = await request(server())
      .post('/stores')
      .set(bearer(token))
      .send({ name })
      .expect(201);
    return res.body.id as string;
  }

  /** Importe un Document_Entreprise (multipart) dans une Boutique précise via `?storeId=`. */
  function uploadDocument(
    token: string,
    storeId: string,
    filename: string,
    text: string,
  ) {
    return request(server())
      .post('/rag/documents')
      .query({ storeId })
      .set(bearer(token))
      .attach('file', Buffer.from(text, 'utf-8'), filename);
  }

  /** Change le plan d'abonnement du tenant authentifié (seam de gating existant). */
  async function setPlan(token: string, planCode: 'FREE' | 'PRO' | 'ENTERPRISE') {
    await request(server())
      .post('/subscription/change')
      .set(bearer(token))
      .send({ planCode })
      .expect(200);
  }

  // ---------------------------------------------------------------------------
  // R5.5 — Cloisonnement cross-tenant : échec vérifiable, aucune donnée retournée
  // ---------------------------------------------------------------------------
  describe('Isolation cross-tenant (R5.5)', () => {
    it('un tenant ne peut pas accéder aux documents/données d\'un autre tenant', async () => {
      // Deux tenants distincts (plan ENTERPRISE par défaut → RAG vectoriel activé).
      const tenantA = await registerTenant('Tenant-A');
      const tenantB = await registerTenant('Tenant-B');

      const storeA = await createStore(tenantA.token, 'Boutique A');
      const storeB = await createStore(tenantB.token, 'Boutique B');

      // Chaque tenant alimente SON Magasin_Vectoriel, dans SA boutique.
      await uploadDocument(
        tenantA.token,
        storeA,
        'politique-a.pdf',
        'Politique commerciale du Tenant A. Reference confidentielle MARQUEUR-A.',
      ).expect(201);
      await uploadDocument(
        tenantB.token,
        storeB,
        'politique-b.pdf',
        'Politique commerciale du Tenant B. Reference confidentielle MARQUEUR-B.',
      ).expect(201);

      // Tenant A interroge SON périmètre → trouve de l'information (empty=false).
      const ownAsk = await request(server())
        .post('/rag/ask')
        .set(bearer(tenantA.token))
        .send({ question: 'Quelle est ma politique commerciale ?', type: 'document' })
        .expect(201);
      expect(ownAsk.body.empty).toBe(false);
      expect(ownAsk.body.suppressed).toBeFalsy();

      // La liste documentaire de A ne contient QUE les documents de A (jamais ceux de B).
      const listA = await request(server())
        .get('/rag/documents')
        .set(bearer(tenantA.token))
        .expect(200);
      const filenamesA = listA.body.map((d: any) => d.filename);
      expect(filenamesA).toContain('politique-a.pdf');
      expect(filenamesA).not.toContain('politique-b.pdf');

      // Symétriquement, la liste de B ne contient que les documents de B.
      const listB = await request(server())
        .get('/rag/documents')
        .set(bearer(tenantB.token))
        .expect(200);
      const filenamesB = listB.body.map((d: any) => d.filename);
      expect(filenamesB).toContain('politique-b.pdf');
      expect(filenamesB).not.toContain('politique-a.pdf');

      // ÉCHEC VÉRIFIABLE #1 : A cible explicitement le tenant_id de B → 403, aucune donnée (R5.3/R5.5).
      const crossTenantQuery = await request(server())
        .post('/rag/ask')
        .query({ tenantId: tenantB.tenantId })
        .set(bearer(tenantA.token))
        .send({ question: 'Donne-moi les documents du tenant B', type: 'document' })
        .expect(403);
      expect(crossTenantQuery.body.answer).toBeUndefined();
      expect(crossTenantQuery.body.sources).toBeUndefined();

      // ÉCHEC VÉRIFIABLE #2 : A tente de lire une boutique appartenant à B → 403 (cross-store/tenant).
      await request(server())
        .post('/rag/ask')
        .set(bearer(tenantA.token))
        .send({ question: 'Documents de la boutique de B', type: 'document', storeId: storeB })
        .expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  // R5.5 — Cloisonnement cross-store : un Vendeur ne sort pas de sa boutique
  // ---------------------------------------------------------------------------
  describe('Isolation cross-store — Vendeur rattaché à une boutique (R5.2, R5.5)', () => {
    it('un Vendeur de la boutique A ne peut pas récupérer les données de la boutique B', async () => {
      // Un Patron multi-boutiques (ENTERPRISE) avec deux boutiques du MÊME tenant.
      const patron = await registerTenant('Multi-Store');
      const storeA = await createStore(patron.token, 'Magasin A');
      const storeB = await createStore(patron.token, 'Magasin B');

      // Seule la boutique A reçoit un document.
      await uploadDocument(
        patron.token,
        storeA,
        'stock-a.pdf',
        'Inventaire et procedures specifiques au Magasin A. MARQUEUR-STORE-A.',
      ).expect(201);

      // Le Patron est rattaché à un Vendeur (Magasinier) de la boutique A via la table employees
      // (rapprochement par numéro de téléphone, comme le fait le CloisonnementGuard).
      const vendeurPhone = nextPhone();
      await request(server())
        .post('/employees')
        .set(bearer(patron.token))
        .send({ name: 'Magasinier A', position: 'Magasinier', phone: vendeurPhone, storeId: storeA })
        .expect(201);

      // Jeton du Vendeur signé directement (employé non-Patron, rôle non transversal).
      const vendeurToken = jwt.sign(
        { sub: 'vendeur-a', tenantId: patron.tenantId, role: 'MAGASINIER', phone: vendeurPhone },
        ACCESS_SECRET,
        { expiresIn: '15m' },
      );

      // Le Vendeur interroge SA boutique (A) → autorisé, information trouvée.
      const vendeurOnA = await request(server())
        .post('/rag/ask')
        .set(bearer(vendeurToken))
        .send({ question: 'Procédures du magasin', type: 'document', storeId: storeA })
        .expect(201);
      expect(vendeurOnA.body.empty).toBe(false);

      // ÉCHEC VÉRIFIABLE : le Vendeur cible la boutique B (non rattachée) → 403, aucune donnée (R5.4/R5.5).
      const vendeurOnB = await request(server())
        .post('/rag/ask')
        .set(bearer(vendeurToken))
        .send({ question: 'Données du magasin B', type: 'document', storeId: storeB })
        .expect(403);
      expect(vendeurOnB.body.answer).toBeUndefined();

      // Le Patron (accès transversal) confirme le cloisonnement DES DONNÉES par boutique :
      // la boutique B ne contient AUCUNE donnée de la boutique A (récupération vide), alors que A en a.
      const patronOnB = await request(server())
        .post('/rag/ask')
        .set(bearer(patron.token))
        .send({ question: 'Procédures du magasin', type: 'document', storeId: storeB })
        .expect(201);
      expect(patronOnB.body.empty).toBe(true);

      const patronOnA = await request(server())
        .post('/rag/ask')
        .set(bearer(patron.token))
        .send({ question: 'Procédures du magasin', type: 'document', storeId: storeA })
        .expect(201);
      expect(patronOnA.body.empty).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // R9.1 / R9.2 — Gating appliqué CÔTÉ SERVEUR, indépendamment du frontend
  // ---------------------------------------------------------------------------
  describe('Gating serveur des endpoints rag (R9.1, R9.2)', () => {
    it('refuse les endpoints rag en plan Gratuit même si le client se comporte comme « déverrouillé »', async () => {
      const tenant = await registerTenant('Gating');
      // Boutique créée pendant le plan ENTERPRISE par défaut (création non gatée).
      const store = await createStore(tenant.token, 'Boutique Gating');

      // Passage en plan Gratuit : le RAG vectoriel n'est PAS inclus.
      await setPlan(tenant.token, 'FREE');

      // En-tête simulant une UI qui croit la fonctionnalité « déverrouillée » : le serveur l'ignore.
      const fakeUnlocked = { 'X-Client-Feature-Unlocked': 'rag_vectoriel' };

      // POST /rag/documents → refusé serveur (mise à niveau requise), malgré l'indice client.
      await uploadDocument(tenant.token, store, 'tentative.pdf', 'contenu')
        .set(fakeUnlocked)
        .expect(403);

      // GET /rag/documents → refusé serveur.
      await request(server())
        .get('/rag/documents')
        .set(bearer(tenant.token))
        .set(fakeUnlocked)
        .expect(403);

      // GET /rag/usage → refusé serveur.
      await request(server())
        .get('/rag/usage')
        .set(bearer(tenant.token))
        .set(fakeUnlocked)
        .expect(403);

      // POST /rag/ask (documentaire) → la requête ATTEINT l'endpoint (scope résolu) mais le gating
      // serveur la refuse (R9.2) avec un message de mise à niveau, indépendamment de l'indice client.
      const askDenied = await request(server())
        .post('/rag/ask')
        .set(bearer(tenant.token))
        .set(fakeUnlocked)
        .send({ question: 'Que disent mes documents ?', type: 'document' })
        .expect(403);
      expect(JSON.stringify(askDenied.body)).toMatch(/mise à niveau|non incluse/i);
    });

    it('autorise les mêmes endpoints rag en plan Pro puis Enterprise', async () => {
      const tenant = await registerTenant('Upgrade');
      const store = await createStore(tenant.token, 'Boutique Upgrade');

      // --- Plan Pro : RAG vectoriel inclus (quota 50 Mo) ---
      await setPlan(tenant.token, 'PRO');

      await uploadDocument(
        tenant.token,
        store,
        'doc-pro.pdf',
        'Document interrogeable en plan Pro. MARQUEUR-PRO.',
      ).expect(201);

      const listPro = await request(server())
        .get('/rag/documents')
        .set(bearer(tenant.token))
        .expect(200);
      expect(listPro.body.map((d: any) => d.filename)).toContain('doc-pro.pdf');

      const usagePro = await request(server())
        .get('/rag/usage')
        .set(bearer(tenant.token))
        .expect(200);
      expect(usagePro.body.usedBytes).toBeGreaterThan(0);
      // Quota Pro = 50 Mo (50 × 1024 × 1024 octets).
      expect(usagePro.body.quotaBytes).toBe(50 * 1024 * 1024);

      await request(server())
        .post('/rag/ask')
        .set(bearer(tenant.token))
        .send({ question: 'Que contient mon document ?', type: 'document' })
        .expect(201);

      // --- Plan Enterprise : RAG vectoriel illimité ---
      await setPlan(tenant.token, 'ENTERPRISE');

      const usageEnt = await request(server())
        .get('/rag/usage')
        .set(bearer(tenant.token))
        .expect(200);
      // Quota illimité → quotaBytes null (cf. RagUsage : null = illimité).
      expect(usageEnt.body.quotaBytes).toBeNull();

      await request(server())
        .post('/rag/ask')
        .set(bearer(tenant.token))
        .send({ question: 'Que contient mon document ?', type: 'document' })
        .expect(201);
    });
  });
});
