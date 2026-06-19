import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { UserEntity } from '../auth/user.entity';
import { StoreEntity } from '../stores/store.entity';
import {
  DEFAULT_PLAN_CODE,
  getPlan,
  isPlanCode,
  isWithinQuota,
  PlanDefinition,
} from './domain/plan';
import { SubscriptionEntity } from './subscription.entity';

export interface SubscriptionOverview {
  planCode: string;
  plan: PlanDefinition;
  status: 'ACTIVE' | 'SUSPENDED';
  usage: { stores: number; users: number };
  currentPeriodEnd?: Date | null;
}

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly subs: Repository<SubscriptionEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
  ) {}

  /** Code du plan courant (ou défaut si aucune ligne). */
  async getPlanCode(tenantId: string): Promise<string> {
    const row = await this.subs.findOne({ where: { tenantId } });
    return row?.planCode ?? DEFAULT_PLAN_CODE;
  }

  /** Définition du plan courant. */
  async getPlan(tenantId: string): Promise<PlanDefinition> {
    return getPlan(await this.getPlanCode(tenantId));
  }

  /** Plan + état de suspension (utilisé par FeatureGuard). */
  async resolve(tenantId: string): Promise<{ plan: PlanDefinition; suspended: boolean }> {
    const sub = await this.subs.findOne({ where: { tenantId } });
    const planCode = sub?.planCode ?? DEFAULT_PLAN_CODE;
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    const suspended = tenant?.status === 'SUSPENDED' || sub?.status === 'SUSPENDED';
    return { plan: getPlan(planCode), suspended };
  }

  /** Aperçu pour le commerçant : plan, statut, usage vs quotas. */
  async getOverview(tenantId: string): Promise<SubscriptionOverview> {
    const sub = await this.subs.findOne({ where: { tenantId } });
    const planCode = sub?.planCode ?? DEFAULT_PLAN_CODE;
    const [stores, users] = await Promise.all([
      this.stores.count({ where: { tenantId } }),
      this.users.count({ where: { tenantId } }),
    ]);
    return {
      planCode,
      plan: getPlan(planCode),
      status: sub?.status ?? 'ACTIVE',
      usage: { stores, users },
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    };
  }

  /** Change le plan d'un tenant (upsert). */
  async changePlan(tenantId: string, planCode: string): Promise<SubscriptionOverview> {
    if (!isPlanCode(planCode)) {
      throw new BadRequestException(`Plan inconnu: ${planCode}`);
    }
    let sub = await this.subs.findOne({ where: { tenantId } });
    if (!sub) {
      sub = this.subs.create({
        tenantId,
        planCode,
        status: 'ACTIVE',
        startedAt: new Date(),
        currentPeriodEnd: null,
      });
    } else {
      sub.planCode = planCode;
    }
    await this.subs.save(sub);
    return this.getOverview(tenantId);
  }

  /** Vérifie le quota de boutiques avant création (lève 400 si dépassé). */
  async assertStoreQuota(tenantId: string): Promise<void> {
    const plan = await this.getPlan(tenantId);
    const used = await this.stores.count({ where: { tenantId } });
    if (!isWithinQuota(used, plan.maxStores)) {
      throw new BadRequestException(
        `Quota de boutiques atteint pour le plan ${plan.name} (max ${plan.maxStores}). ` +
          'Passez à un plan supérieur.',
      );
    }
  }
}
