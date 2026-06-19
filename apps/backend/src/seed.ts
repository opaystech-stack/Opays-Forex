import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { AppModule } from './app.module';
import { TenantEntity } from './auth/tenant.entity';
import { UserEntity } from './auth/user.entity';
import { Role } from './common/auth/roles.enum';
import { listPlans } from './subscriptions/domain/plan';

/**
 * Script d'initialisation (seeding) — exécuter via `npm run seed`.
 *
 * - Affiche le catalogue de plans d'abonnement (Free/Pro/Enterprise), défini dans le code
 *   (`subscriptions/domain/plan.ts`) et donc disponible sans insertion en base.
 * - Crée (de façon idempotente) :
 *     • le tenant « plateforme » + le compte Super Admin (équipe OpaysBiz) ;
 *     • un tenant de démonstration « Boutique Demo » + un Propriétaire et un Caissier,
 *       pour tester l'espace de vente et le RBAC.
 *
 * L'authentification d'OpaysBiz se fait par NUMERO DE TELEPHONE (pas par e-mail).
 * Respecte la configuration de base active (sqljs en dev, PostgreSQL si DB_TYPE=postgres).
 */
const PLATFORM_TENANT_ID = 'opaysbiz-platform';
const DEMO_TENANT_ID = 'demo-tenant';
const SALT_ROUNDS = 10;

// eslint-disable-next-line no-console
const log = (msg: string): void => console.log(`[seed] ${msg}`);

async function ensureTenant(
  repo: Repository<TenantEntity>,
  id: string,
  name: string,
): Promise<void> {
  const existing = await repo.findOne({ where: { id } });
  if (existing) {
    log(`Tenant deja present : ${name} (${id}).`);
    return;
  }
  await repo.save(repo.create({ id, name, status: 'ACTIVE' }));
  log(`Tenant cree : ${name} (${id}).`);
}

async function ensureUser(
  repo: Repository<UserEntity>,
  params: { tenantId: string; name: string; phone: string; password: string; role: Role },
): Promise<void> {
  const existing = await repo.findOne({ where: { phone: params.phone } });
  if (existing) {
    log(`Utilisateur deja present : ${params.phone} (${params.role}).`);
    return;
  }
  const passwordHash = await bcrypt.hash(params.password, SALT_ROUNDS);
  await repo.save(
    repo.create({
      id: randomUUID(),
      tenantId: params.tenantId,
      name: params.name,
      phone: params.phone,
      passwordHash,
      role: params.role,
    }),
  );
  log(`Utilisateur cree : ${params.phone} (${params.role}).`);
}

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const dataSource = app.get(DataSource);
    const tenants = dataSource.getRepository(TenantEntity);
    const users = dataSource.getRepository(UserEntity);

    log('Catalogue de plans d\'abonnement :');
    for (const plan of listPlans()) {
      log(
        `  - ${plan.code} (${plan.name}) : ${plan.features.length} fonctionnalites, ` +
          `${plan.priceMonthlyMinor / 100} ${plan.currency}/mois`,
      );
    }

    // 1) Super Admin (équipe OpaysBiz).
    const adminPhone = process.env.SUPER_ADMIN_PHONE ?? '+243990000000';
    const adminPassword = process.env.SUPER_ADMIN_PASSWORD ?? 'Admin@2024';
    const adminName = process.env.SUPER_ADMIN_NAME ?? 'Super Admin OpaysBiz';

    await ensureTenant(tenants, PLATFORM_TENANT_ID, 'OpaysBiz Platform');
    await ensureUser(users, {
      tenantId: PLATFORM_TENANT_ID,
      name: adminName,
      phone: adminPhone,
      password: adminPassword,
      role: Role.SUPER_ADMIN,
    });

    // 2) Tenant de démonstration : Propriétaire + Caissier.
    const ownerPhone = process.env.DEMO_OWNER_PHONE ?? '+243810000001';
    const ownerPassword = process.env.DEMO_OWNER_PASSWORD ?? 'Patron@2024';
    const cashierPhone = process.env.DEMO_CASHIER_PHONE ?? '+243810000002';
    const cashierPassword = process.env.DEMO_CASHIER_PASSWORD ?? 'Caisse@2024';

    await ensureTenant(tenants, DEMO_TENANT_ID, 'Boutique Demo');
    await ensureUser(users, {
      tenantId: DEMO_TENANT_ID,
      name: 'Patron Demo',
      phone: ownerPhone,
      password: ownerPassword,
      role: Role.PROPRIETAIRE,
    });
    await ensureUser(users, {
      tenantId: DEMO_TENANT_ID,
      name: 'Caissier Demo',
      phone: cashierPhone,
      password: cashierPassword,
      role: Role.CAISSIER,
    });

    log('---------------------------------------------');
    log('Identifiants de test (connexion par telephone) :');
    log(`  Super Admin   : ${adminPhone} / ${adminPassword}`);
    log(`  Proprietaire  : ${ownerPhone} / ${ownerPassword}`);
    log(`  Caissier      : ${cashierPhone} / ${cashierPassword}`);
    log('Seed termine avec succes.');
  } finally {
    await app.close();
  }
}

seed().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('[seed] Echec du seed :', error);
  process.exit(1);
});
