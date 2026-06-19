import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { SetTenantPlanDto } from './dto/platform.dto';
import { PlatformAdminService } from './platform-admin.service';

/**
 * Administration plateforme (équipe OpaysBiz). STRICTEMENT réservé au SUPER_ADMIN.
 *
 * Opère INTER-tenant : l'identifiant de tenant vient des paramètres d'URL, jamais du JWT
 * (pas de `@TenantId()`). Aucune donnée financière n'est exposée (cf. PlatformAdminService).
 */
@Controller('platform')
@Roles(Role.SUPER_ADMIN)
export class PlatformAdminController {
  constructor(private readonly platform: PlatformAdminService) {}

  @Get('stats')
  stats() {
    return this.platform.stats();
  }

  @Get('tenants')
  tenants() {
    return this.platform.listTenants();
  }

  @Post('tenants/:id/plan')
  @HttpCode(200)
  setPlan(@Param('id') id: string, @Body() dto: SetTenantPlanDto) {
    return this.platform.setPlan(id, dto.planCode);
  }

  @Post('tenants/:id/suspend')
  @HttpCode(200)
  suspend(@Param('id') id: string) {
    return this.platform.setStatus(id, 'SUSPENDED');
  }

  @Post('tenants/:id/activate')
  @HttpCode(200)
  activate(@Param('id') id: string) {
    return this.platform.setStatus(id, 'ACTIVE');
  }
}
