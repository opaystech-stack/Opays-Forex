import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post('run-credit-reminders')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  runCreditReminders(@TenantId() tenantId: string) {
    return this.notifications.runCreditReminders(tenantId);
  }

  @Post('run-daily-summary')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  runDailySummary(@TenantId() tenantId: string) {
    return this.notifications.runDailySummary(tenantId);
  }

  @Get('messages')
  listMessages(@TenantId() tenantId: string) {
    return this.notifications.listMessages(tenantId);
  }
}
