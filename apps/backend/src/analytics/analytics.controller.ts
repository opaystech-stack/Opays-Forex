import { Controller, Get, Query } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { AnalyticsService } from './analytics.service';

/**
 * `AnalyticsController` — rapports et tableaux analytiques du tenant.
 *
 * Contrôle d'accès Role ET Abonnement appliqué côté serveur, indépendamment de l'UI (R10.6) :
 *  - Role : `@Roles(...)` (RolesGuard global) restreint aux rôles décisionnels.
 *  - Abonnement : `@RequiresFeature('advanced_reports')` (FeatureGuard global) sur les rapports
 *    avancés (séries temporelles, prévisions). Le `dashboard` de base reste une capacité « cœur »
 *    disponible sur tous les plans (cf. `feature.ts`), donc role-gated uniquement.
 *
 * L'accès aux rapports avancés est autorisé SSI le Role ET l'Abonnement le permettent, sinon 403.
 */
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Tableau de bord de base (capacité cœur, tous plans) — role-gated uniquement. */
  @Get('dashboard')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  dashboard(@TenantId() tenantId: string) {
    return this.analytics.dashboard(tenantId);
  }

  /** Rapport avancé — séries de ventes par jour (gaté Role + Abonnement). */
  @Get('sales-by-day')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  @RequiresFeature('advanced_reports')
  salesByDay(@TenantId() tenantId: string, @Query('days') days?: string) {
    return this.analytics.salesByDay(tenantId, Number(days) || 14);
  }

  /** Rapport avancé — prévisions (gaté Role + Abonnement). */
  @Get('forecast')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  @RequiresFeature('advanced_reports')
  forecast(@TenantId() tenantId: string, @Query('days') days?: string) {
    return this.analytics.forecast(tenantId, Number(days) || 7);
  }
}
