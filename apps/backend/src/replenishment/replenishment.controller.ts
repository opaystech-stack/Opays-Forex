import { Controller, Get } from '@nestjs/common';
import { TenantId } from '../common/auth/decorators';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { ReplenishmentService } from './replenishment.service';

/**
 * `ReplenishmentController` — alertes de réapprovisionnement.
 *
 * Gate : `@RequiresFeature('stock_replenishment')` — réservé au plan ENTERPRISE.
 */
@Controller('replenishment')
export class ReplenishmentController {
  constructor(private readonly replenishment: ReplenishmentService) {}

  @Get('alerts')
  @RequiresFeature('stock_replenishment')
  alerts(@TenantId() tenantId: string) {
    return this.replenishment.getAlerts(tenantId);
  }
}