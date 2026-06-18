import { Body, Controller, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreateMovementDto } from './dto/create-movement.dto';
import { StockService } from './stock.service';

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Post('movements')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER)
  record(@TenantId() tenantId: string, @Body() dto: CreateMovementDto) {
    return this.stock.recordMovement(tenantId, dto);
  }
}
