import { Body, Controller, Post } from '@nestjs/common';
import { CreateMovementDto } from './dto/create-movement.dto';
import { StockService } from './stock.service';

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Post('movements')
  record(@Body() dto: CreateMovementDto) {
    return this.stock.recordMovement(dto);
  }
}
