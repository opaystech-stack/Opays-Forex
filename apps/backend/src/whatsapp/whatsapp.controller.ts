import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { InboundMessageDto } from './dto/whatsapp.dto';
import { WhatsAppFunnelService } from './whatsapp-funnel.service';
import { WhatsAppOrderStatus } from './whatsapp-order.entity';

@Controller('whatsapp')
@RequiresFeature('whatsapp')
export class WhatsAppController {
  constructor(private readonly funnel: WhatsAppFunnelService) {}

  @Post('inbound')
  @HttpCode(201)
  inbound(@TenantId() tenantId: string, @Body() dto: InboundMessageDto) {
    return this.funnel.inbound(tenantId, dto);
  }

  @Get('orders')
  findAll(@TenantId() tenantId: string, @Query('status') status?: WhatsAppOrderStatus) {
    return this.funnel.findAll(tenantId, status);
  }

  @Get('orders/:id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.findOne(tenantId, id);
  }

  @Post('orders/:id/confirm')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMMERCIAL)
  confirm(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.confirm(tenantId, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.funnel.cancel(tenantId, id);
  }
}
