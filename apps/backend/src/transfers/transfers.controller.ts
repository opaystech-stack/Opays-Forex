import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { TransfersService } from './transfers.service';

@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER, Role.LOGISTICIEN)
  create(@TenantId() tenantId: string, @Body() dto: CreateTransferDto) {
    return this.transfers.create(tenantId, dto);
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.transfers.findAll(tenantId);
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transfers.findOne(tenantId, id);
  }

  @Post(':id/ship')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER, Role.LOGISTICIEN)
  ship(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transfers.ship(tenantId, id);
  }

  @Post(':id/receive')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER, Role.LOGISTICIEN)
  receive(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transfers.receive(tenantId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER, Role.LOGISTICIEN)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.transfers.cancel(tenantId, id);
  }
}
