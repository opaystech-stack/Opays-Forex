import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { listPlans } from './domain/plan';
import { ChangePlanDto } from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

/** Gestion de l'abonnement par le commerçant (Merchant Admin). */
@Controller('subscription')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  /** Catalogue des plans (tout utilisateur authentifié). */
  @Get('plans')
  plans() {
    return listPlans();
  }

  /** Abonnement courant du tenant : plan, statut, usage vs quotas. */
  @Get()
  current(@TenantId() tenantId: string) {
    return this.subscriptions.getOverview(tenantId);
  }

  /** Changement de plan (self-service). Non gaté pour permettre l'upgrade depuis FREE. */
  @Post('change')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE)
  change(@TenantId() tenantId: string, @Body() dto: ChangePlanDto) {
    return this.subscriptions.changePlan(tenantId, dto.planCode);
  }
}
