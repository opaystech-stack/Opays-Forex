import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { ValuationMethod } from '../stock/domain/valuation';
import { StockService } from '../stock/stock.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly stock: StockService,
  ) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  create(@TenantId() tenantId: string, @Body() dto: CreateProductDto) {
    return this.products.create(tenantId, dto);
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.products.findAll(tenantId);
  }

  @Get('barcode/:barcode')
  @RequiresFeature('barcode_scanner')
  findByBarcode(@TenantId() tenantId: string, @Param('barcode') barcode: string) {
    return this.products.findByBarcode(tenantId, barcode);
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.findOne(tenantId, id);
  }

  @Patch(':id')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  @HttpCode(204)
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.products.remove(tenantId, id);
  }

  @Get(':id/stock')
  async getStock(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Query('method') method?: string,
    @Query('storeId') storeId?: string,
  ) {
    await this.products.findOne(tenantId, id); // 404 si hors tenant
    const valuationMethod: ValuationMethod = method === 'fifo' ? 'fifo' : 'cmup';
    return this.stock.getStockSummary(tenantId, id, valuationMethod, storeId);
  }
}
