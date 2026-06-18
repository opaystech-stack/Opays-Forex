import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { StockService } from '../stock/stock.service';
import { ValuationMethod } from '../stock/domain/valuation';
import { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';
import { StoresService } from './stores.service';

@Controller('stores')
export class StoresController {
  constructor(
    private readonly stores: StoresService,
    private readonly stock: StockService,
  ) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  create(@TenantId() tenantId: string, @Body() dto: CreateStoreDto) {
    return this.stores.create(tenantId, dto);
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.stores.findAll(tenantId);
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.stores.findOne(tenantId, id);
  }

  @Patch(':id')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStoreDto,
  ) {
    return this.stores.update(tenantId, id, dto);
  }

  /** Stock d'un produit dans ce magasin (valorisation FIFO/CMUP). */
  @Get(':id/stock/:productId')
  async storeStock(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('productId') productId: string,
  ) {
    await this.stores.findOne(tenantId, id); // 404 si hors tenant
    const method: ValuationMethod = 'cmup';
    return this.stock.getStockSummary(tenantId, productId, method, id);
  }
}
