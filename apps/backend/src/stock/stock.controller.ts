import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { StockService } from '../stock/stock.service';
import { CreateMovementDto } from './dto/create-movement.dto';
import { StockMovementEntity } from './stock-movement.entity';

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('movements')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER, Role.COMPTABLE, Role.COMMERCIAL)
  getMovements(
    @TenantId() tenantId: string,
    @Query('productId') productId?: string,
    @Query('storeId') storeId?: string,
  ): Promise<StockMovementEntity[]> {
    if (!productId) {
      return this.stock.recentMovements(tenantId, storeId ?? undefined);
    }
    return this.stock.getMovements(tenantId, productId, storeId ?? undefined);
  }

  @Post('movements')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER)
  record(@TenantId() tenantId: string, @Body() dto: CreateMovementDto) {
    return this.stock.recordMovement(tenantId, dto);
  }
}
