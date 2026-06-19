import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { QuoteDto, SubscribeDto } from './dto/insurance.dto';
import { InsuranceService } from './insurance.service';

@Controller('insurance')
@RequiresFeature('financial_services')
export class InsuranceController {
  constructor(private readonly insurance: InsuranceService) {}

  /** Catalogue des produits d'assurance. */
  @Get('products')
  products() {
    return this.insurance.listProducts();
  }

  /** Devis de prime (réutilise le risk_band du scoring du tenant). */
  @Post('quote')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  quote(@TenantId() tenantId: string, @Body() dto: QuoteDto) {
    return this.insurance.quote(tenantId, dto);
  }

  /** Souscription d'une police (ACTIVE, prime figée). */
  @Post('policies')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  subscribe(@TenantId() tenantId: string, @Body() dto: SubscribeDto) {
    return this.insurance.subscribe(tenantId, dto);
  }

  /** Polices du tenant. */
  @Get('policies')
  listPolicies(@TenantId() tenantId: string) {
    return this.insurance.listPolicies(tenantId);
  }

  /** Annulation d'une police. */
  @Post('policies/:id/cancel')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.insurance.cancel(tenantId, id);
  }
}
