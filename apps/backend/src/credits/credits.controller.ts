import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreditsService } from './credits.service';
import { AddPaymentDto, CreateCreditDto } from './dto/credit.dto';

@Controller('credits')
export class CreditsController {
  constructor(private readonly credits: CreditsService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMPTABLE, Role.COMMERCIAL)
  create(@TenantId() tenantId: string, @Body() dto: CreateCreditDto) {
    return this.credits.create(tenantId, dto);
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Query('customerId') customerId?: string,
    @Query('overdue') overdue?: string,
  ) {
    return this.credits.findAll(tenantId, {
      customerId,
      overdue: overdue === 'true',
    });
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.credits.findOne(tenantId, id);
  }

  @Post(':id/payments')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMPTABLE)
  addPayment(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: AddPaymentDto,
  ) {
    return this.credits.addPayment(tenantId, id, dto);
  }
}
