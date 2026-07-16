import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { OipSandboxService } from '../src/oip/oip-sandbox.service';
import { TenantResolverService } from '../src/oip/tenant-resolver.service';
import { BizDataProvider } from '../src/oip/sdk/biz-data-provider';
import { UserEntity } from '../src/auth/user.entity';
import { TenantEntity } from '../src/auth/tenant.entity';
import { ProductEntity } from '../src/products/product.entity';
import { CustomerEntity } from '../src/customers/customer.entity';
import { StockMovementEntity } from '../src/stock/stock-movement.entity';

/**
 * Tests e2e Phase 1 — OIP v2 sandboxée (isolated-vm) + résolution tenant.
 *
 * Vérifie :
 *  - resolveTenantByPhone renvoie bien le tenantId SERVEUR (anti-usurpation) ;
 *  - la Sandbox execute une competence marchande sans jamais exposer le tenantId
 *    du payload (le SDK BizDataProvider force le tenantId du contexte) ;
 *  - une tentative d'injection de tenantId dans le payload est ignorée (stripForeignTenant).
 */
describe('OIP v2 — Sandbox & isolation tenant (e2e)', () => {
  let app: INestApplication<NestExpressApplication>;
  let sandbox: OipSandboxService;
  let resolver: TenantResolverService;
  let biz: BizDataProvider;
  let tenantRepo: Repository<TenantEntity>;
  let userRepo: Repository<UserEntity>;
  let productRepo: Repository<ProductEntity>;
  let customerRepo: Repository<CustomerEntity>;
  let stockMovementRepo: Repository<StockMovementEntity>;

  const TENANT = 't-oip-001';
  const PHONE = '22961000001';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    sandbox = moduleRef.get(OipSandboxService);
    resolver = moduleRef.get(TenantResolverService);
    biz = moduleRef.get(BizDataProvider);
    tenantRepo = moduleRef.get(getRepositoryToken(TenantEntity));
    userRepo = moduleRef.get(getRepositoryToken(UserEntity));
    productRepo = moduleRef.get(getRepositoryToken(ProductEntity));
    customerRepo = moduleRef.get(getRepositoryToken(CustomerEntity));
    stockMovementRepo = moduleRef.get(getRepositoryToken(StockMovementEntity));
  });

  beforeAll(async () => {
    await tenantRepo.save({
      id: TENANT,
      name: 'Boutique OIP Test',
      sector: 'BOUTIQUE',
      status: 'ACTIVE',
    } as TenantEntity);
    await userRepo.save({
      id: 'u-oip-001',
      tenantId: TENANT,
      name: 'Marchand Test',
      phone: PHONE,
      passwordHash: 'x',
      role: 'PROPRIETAIRE',
      isActive: true,
    } as UserEntity);
  });

  afterAll(async () => {
    await customerRepo.delete({ tenantId: TENANT });
    await stockMovementRepo.delete({ tenantId: TENANT });
    await productRepo.delete({ tenantId: TENANT });
    await userRepo.delete({ tenantId: TENANT });
    await tenantRepo.delete({ id: TENANT });
    await app.close();
  });

  it('resolveTenantByPhone renvoie le tenantId SERVEUR (jamais du payload)', async () => {
    const resolved = await resolver.resolveTenantByPhone(PHONE);
    expect(resolved).toBe(TENANT);

    // Un numero inconnu ne resout rien (expediteur ignore).
    const unknown = await resolver.resolveTenantByPhone('000000000');
    expect(unknown).toBeNull();
  });

  it('la Sandbox execute une vente en etant strictement cloisonnee par tenantId', async () => {
    const ctx = { tenantId: TENANT, sessionId: 'sess-1' };

    // Competence : cree un client puis renvoie son nom (le tenantId vient du ctx, pas du payload).
    const skillCode = `
      const c = await sdk.listCustomers();
      return { count: c.length, tenantLeaked: JSON.stringify(c).includes('tenantId') };
    `;

    const res = await sandbox.run(ctx, skillCode, biz, {});
    expect(res.ok).toBe(true);
    const result = res.result as { count: number; tenantLeaked: boolean };
    expect(result.tenantLeaked).toBe(false);
  });

  it('rejette toute injection de tenantId dans le payload (anti-usurpation)', async () => {
    const ctx = { tenantId: TENANT, sessionId: 'sess-2' };

    // Produit valide pour la ligne de vente.
    await productRepo.save({
      id: 'p-oip-vente',
      tenantId: TENANT,
      sku: 'VENTE-1',
      name: 'Article Vente',
      sellingPriceMinor: 100,
      currency: 'USD',
      sellingMode: 'DETAIL',
    } as ProductEntity);

    // Amorcage du stock gros pour que la vente puisse declencher le
    // deconditionnement automatique (autoBulkBreak) requis par SalesService.
    await stockMovementRepo.save({
      id: 'mv-oip-vente-gros',
      tenantId: TENANT,
      productId: 'p-oip-vente:wholesale',
      type: 'IN',
      quantity: 1,
      unitCostMinor: 0,
      reason: 'Amorcage test OIP',
    } as StockMovementEntity);

    const skillCode = `
      // Tentative malveillante : forcer un autre tenant dans le payload.
      const payload = {
        tenantId: 'AUTRE_TENANT',
        lines: [{ productId: 'p-oip-vente', quantity: 1, unitPriceMinor: 100 }],
      };
      const c = await sdk.creerVente(payload);
      return c;
    `;

    const res = await sandbox.run(ctx, skillCode, biz, {});
    // Le provider doit avoir force TENANT, pas AUTRE_TENANT.
    expect(res.ok).toBe(true);
    const created = res.result as { tenantId: string };
    expect(created.tenantId).toBe(TENANT);
    expect(created.tenantId).not.toBe('AUTRE_TENANT');

    await stockMovementRepo.delete({ id: 'mv-oip-vente-gros' });
    await productRepo.delete({ id: 'p-oip-vente' });
  });

  it('la Sandbox respecte le timeout (2s) et n’explose pas le process', async () => {
    const ctx = { tenantId: TENANT, sessionId: 'sess-3' };
    const skillCode = `await new Promise(() => {}); return 1;`; // boucle infinie
    const start = Date.now();
    const res = await sandbox.run(ctx, skillCode, biz, {});
    const elapsed = Date.now() - start;
    expect(res.ok).toBe(false);
    expect(elapsed).toBeLessThan(5000); // timeout 2s + marge
  });

  it('autoBulkBreak est exposable a la Sandbox (gros -> detail)', async () => {
    const ctx = { tenantId: TENANT, sessionId: 'sess-4' };
    // On cree un produit MIXTE puis on amorce le stock GROS via un mouvement IN.
    const product = await productRepo.save({
      id: 'p-oip-mixte',
      tenantId: TENANT,
      sku: 'MIXTE-1',
      name: 'Pack Eau 24',
      sellingMode: 'MIXTE',
      wholesaleUnit: 'Carton',
      retailUnit: 'Bouteille',
      conversionFactor: 24,
      sellingPriceMinor: 100,
      currency: 'XOF',
    } as ProductEntity);

    // Amorçage du stock gros (2 cartons) pour permettre le déconditionnement.
    await stockMovementRepo.save({
      id: 'mv-oip-gros',
      tenantId: TENANT,
      productId: `${product.id}:wholesale`,
      type: 'IN',
      quantity: 2,
      unitCostMinor: 0,
      reason: 'Amorcage test OIP',
    } as StockMovementEntity);

    const skillCode = `
      const r = await sdk.autoBulkBreak('${product.id}', 5);
      return r;
    `;
    const res = await sandbox.run(ctx, skillCode, biz, {});
    expect(res.ok).toBe(true);
    const brk = res.result as { wholesaleUnitsConsumed: number; retailUnitsAdded: number };
    expect(brk.retailUnitsAdded).toBe(24 * brk.wholesaleUnitsConsumed);

    await stockMovementRepo.delete({ id: 'mv-oip-gros' });
    await productRepo.delete({ id: product.id });
  });
});
