import { Controller, Get, Query } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  dashboard(@TenantId() tenantId: string) {
    return this.analytics.dashboard(tenantId);
  }

  @Get('sales-by-day')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  salesByDay(@TenantId() tenantId: string, @Query('days') days?: string) {
    return this.analytics.salesByDay(tenantId, Number(days) || 14);
  }

  @Get('forecast')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  forecast(@TenantId() tenantId: string, @Query('days') days?: string) {
    return this.analytics.forecast(tenantId, Number(days) || 7);
  }
}
