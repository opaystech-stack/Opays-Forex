import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { AgentsService } from './agents.service';
import { ToggleAgentDto } from './dto/agent.dto';

@Controller('agents')
@RequiresFeature('ai_agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.agents.listAgents(tenantId);
  }

  @Post(':key/toggle')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  toggle(
    @TenantId() tenantId: string,
    @Param('key') key: string,
    @Body() dto: ToggleAgentDto,
  ) {
    return this.agents.toggle(tenantId, key, dto.enabled);
  }

  @Post(':key/run')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMMERCIAL, Role.COMPTABLE)
  run(@TenantId() tenantId: string, @Param('key') key: string) {
    return this.agents.run(tenantId, key);
  }
}
