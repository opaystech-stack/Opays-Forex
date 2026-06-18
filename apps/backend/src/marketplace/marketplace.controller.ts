import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { TenantId } from '../common/auth/decorators';
import {
  CreateListingDto,
  PlaceOrderDto,
  UpdateOrderStatusDto,
} from './dto/marketplace.dto';
import { MarketplaceService } from './marketplace.service';

@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly marketplace: MarketplaceService) {}

  @Post('listings')
  createListing(@TenantId() tenantId: string, @Body() dto: CreateListingDto) {
    return this.marketplace.createListing(tenantId, dto);
  }

  @Get('listings')
  browse(@TenantId() tenantId: string, @Query('excludeOwn') excludeOwn?: string) {
    return this.marketplace.browse(tenantId, excludeOwn === 'true');
  }

  @Get('listings/mine')
  myListings(@TenantId() tenantId: string) {
    return this.marketplace.myListings(tenantId);
  }

  @Post('orders')
  placeOrder(@TenantId() tenantId: string, @Body() dto: PlaceOrderDto) {
    return this.marketplace.placeOrder(tenantId, dto);
  }

  @Get('orders')
  myOrders(@TenantId() tenantId: string) {
    return this.marketplace.myOrders(tenantId);
  }

  @Get('orders/received')
  receivedOrders(@TenantId() tenantId: string) {
    return this.marketplace.receivedOrders(tenantId);
  }

  @Post('orders/:id/status')
  @HttpCode(200)
  updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.marketplace.updateStatus(tenantId, id, dto);
  }
}
