import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { CreateWebhookDto, ToggleWebhookDto } from './dto/webhook.dto';
import { WebhooksService } from './webhooks.service';

@Controller('webhooks')
@RequiresFeature('webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  subscribe(@TenantId() tenantId: string, @Body() dto: CreateWebhookDto) {
    return this.webhooks.subscribe(tenantId, dto);
  }

  @Get()
  list(@TenantId() tenantId: string) {
    return this.webhooks.list(tenantId);
  }

  @Post(':id/toggle')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  toggle(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: ToggleWebhookDto,
  ) {
    return this.webhooks.toggle(tenantId, id, dto.active);
  }

  @Get('deliveries')
  deliveries(@TenantId() tenantId: string) {
    return this.webhooks.listDeliveries(tenantId);
  }
}
