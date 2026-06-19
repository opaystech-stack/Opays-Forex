import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { CreditScoringService } from './credit-scoring.service';
import { CreateLoanApplicationDto } from './dto/credit-scoring.dto';

@Controller('credit-scoring')
@RequiresFeature('financial_services')
export class CreditScoringController {
  constructor(private readonly creditScoring: CreditScoringService) {}

  /** Score de crédit courant du tenant (features auto-dérivées de son historique). */
  @Get('score')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  score(@TenantId() tenantId: string) {
    return this.creditScoring.currentScore(tenantId);
  }

  /** Crée une demande de micro-crédit (montant souhaité) avec décision automatique. */
  @Post('applications')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  createApplication(@TenantId() tenantId: string, @Body() dto: CreateLoanApplicationDto) {
    return this.creditScoring.createApplication(tenantId, dto);
  }

  /** Historique des demandes de crédit du tenant. */
  @Get('applications')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  listApplications(@TenantId() tenantId: string) {
    return this.creditScoring.listApplications(tenantId);
  }
}
