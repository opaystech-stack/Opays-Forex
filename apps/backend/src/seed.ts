import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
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
 * - Crée (de façon idempotente) le tenant « plateforme » et le premier compte Super Admin
 *   à partir des variables d'environnement SUPER_ADMIN_PHONE / SUPER_ADMIN_PASSWORD / SUPER_ADMIN_NAME.
 *
 * Respecte la configuration de base de données active (sqljs en dev, PostgreSQL si DB_TYPE=postgres).
 */
const PLATFORM_TENANT_ID = 'opaysbiz-platform';
const SALT_ROUNDS = 10;

// eslint-disable-next-line no-console
const log = (msg: string): void => console.log(`[seed] ${msg}`);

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

    const phone = process.env.SUPER_ADMIN_PHONE ?? '+243990000000';
    const password = process.env.SUPER_ADMIN_PASSWORD ?? 'ChangeMe!2024';
    const name = process.env.SUPER_ADMIN_NAME ?? 'Super Admin OpaysBiz';

    let tenant = await tenants.findOne({ where: { id: PLATFORM_TENANT_ID } });
    if (!tenant) {
      tenant = tenants.create({
        id: PLATFORM_TENANT_ID,
        name: 'OpaysBiz Platform',
        status: 'ACTIVE',
      });
      await tenants.save(tenant);
      log('Tenant plateforme cree.');
    } else {
      log('Tenant plateforme deja present.');
    }

    const existing = await users.findOne({ where: { phone } });
    if (existing) {
      log(`Super Admin deja present (${phone}).`);
    } else {
      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      await users.save(
        users.create({
          id: randomUUID(),
          tenantId: PLATFORM_TENANT_ID,
          name,
          phone,
          passwordHash,
          role: Role.SUPER_ADMIN,
        }),
      );
      log(`Super Admin cree : ${phone}`);
    }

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
