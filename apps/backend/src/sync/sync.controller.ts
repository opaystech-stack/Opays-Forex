import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { TenantId } from '../common/auth/decorators';
import { SyncPullQueryDto, SyncPushDto } from './dto/sync.dto';
import { SyncService } from './sync.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('push')
  @HttpCode(200)
  push(@TenantId() tenantId: string, @Body() dto: SyncPushDto) {
    return this.sync.push(tenantId, dto);
  }

  @Get('pull')
  pull(@TenantId() tenantId: string, @Query() query: SyncPullQueryDto) {
    return this.sync.pull(tenantId, query.since);
  }
}
