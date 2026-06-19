import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { UserEntity } from '../auth/user.entity';
import { StoreEntity } from '../stores/store.entity';
import { DEFAULT_PLAN_CODE, PLAN_CODES } from '../subscriptions/domain/plan';
import { SubscriptionEntity } from '../subscriptions/subscription.entity';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

/**
 * Vue plateforme d'un tenant — STRICTEMENT opérationnelle.
 * Aucune donnée financière (CA, ventes, montants) n'est exposée : le Super Admin n'y a pas accès.
 */
export interface PlatformTenantView {
  id: string;
  name: string;
  status: 'ACTIVE' | 'SUSPENDED';
  planCode: string;
  userCount: number;
  storeCount: number;
  createdAt: Date;
}

export interface PlatformStats {
  tenantCount: number;
  userCount: number;
  storeCount: number;
  suspendedCount: number;
  planDistribution: Record<string, number>;
}

@Injectable()
export class PlatformAdminService {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(SubscriptionEntity)
    private readonly subs: Repository<SubscriptionEntity>,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  private async planCodeOf(tenantId: string): Promise<string> {
    const sub = await this.subs.findOne({ where: { tenantId } });
    return sub?.planCode ?? DEFAULT_PLAN_CODE;
  }

  /** Statistiques globales, sans aucune donnée financière. */
  async stats(): Promise<PlatformStats> {
    const tenants = await this.tenants.find();
    const planDistribution: Record<string, number> = {};
    for (const code of PLAN_CODES) {
      planDistribution[code] = 0;
    }
    for (const tenant of tenants) {
      const code = await this.planCodeOf(tenant.id);
      planDistribution[code] = (planDistribution[code] ?? 0) + 1;
    }
    const [userCount, storeCount] = await Promise.all([
      this.users.count(),
      this.stores.count(),
    ]);
    return {
      tenantCount: tenants.length,
      userCount,
      storeCount,
      suspendedCount: tenants.filter((t) => t.status === 'SUSPENDED').length,
      planDistribution,
    };
  }

  /** Liste opérationnelle des tenants (jamais de montants financiers). */
  async listTenants(): Promise<PlatformTenantView[]> {
    const tenants = await this.tenants.find({ order: { createdAt: 'ASC' } });
    const views: PlatformTenantView[] = [];
    for (const tenant of tenants) {
      const [userCount, storeCount, planCode] = await Promise.all([
        this.users.count({ where: { tenantId: tenant.id } }),
        this.stores.count({ where: { tenantId: tenant.id } }),
        this.planCodeOf(tenant.id),
      ]);
      views.push({
        id: tenant.id,
        name: tenant.name,
        status: tenant.status ?? 'ACTIVE',
        planCode,
        userCount,
        storeCount,
        createdAt: tenant.createdAt,
      });
    }
    return views;
  }

  private async getTenantOrThrow(id: string): Promise<TenantEntity> {
    const tenant = await this.tenants.findOne({ where: { id } });
    if (!tenant) {
      throw new NotFoundException(`Tenant introuvable: ${id}`);
    }
    return tenant;
  }

  async setPlan(tenantId: string, planCode: string): Promise<PlatformTenantView> {
    await this.getTenantOrThrow(tenantId);
    await this.subscriptions.changePlan(tenantId, planCode);
    return this.viewOf(tenantId);
  }

  async setStatus(
    tenantId: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ): Promise<PlatformTenantView> {
    const tenant = await this.getTenantOrThrow(tenantId);
    tenant.status = status;
    await this.tenants.save(tenant);
    return this.viewOf(tenantId);
  }

  private async viewOf(tenantId: string): Promise<PlatformTenantView> {
    const tenant = await this.getTenantOrThrow(tenantId);
    const [userCount, storeCount, planCode] = await Promise.all([
      this.users.count({ where: { tenantId } }),
      this.stores.count({ where: { tenantId } }),
      this.planCodeOf(tenantId),
    ]);
    return {
      id: tenant.id,
      name: tenant.name,
      status: tenant.status ?? 'ACTIVE',
      planCode,
      userCount,
      storeCount,
      createdAt: tenant.createdAt,
    };
  }
}
