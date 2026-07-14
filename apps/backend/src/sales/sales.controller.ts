import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SalesService } from './sales.service';

@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMMERCIAL)
  create(@TenantId() tenantId: string, @Body() dto: CreateSaleDto) {
    return this.sales.create(tenantId, dto);
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.sales.findAll(tenantId);
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.sales.findOne(tenantId, id);
  }

  @Delete(':id')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  @HttpCode(204)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.sales.cancel(tenantId, id);
  }
}
