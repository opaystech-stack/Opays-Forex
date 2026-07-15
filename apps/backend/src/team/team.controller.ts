import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { InviteUserDto, UpdateTeamMemberDto } from '../auth/dto/team.dto';
import { TeamService } from './team.service';

@Controller('team')
@Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.SUPER_ADMIN)
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Post('invite')
  invite(@TenantId() tenantId: string, @Body() dto: InviteUserDto) {
    return this.team.invite(tenantId, dto);
  }

  @Get()
  list(@TenantId() tenantId: string) {
    return this.team.list(tenantId);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateTeamMemberDto,
  ) {
    return this.team.update(tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(Role.PROPRIETAIRE, Role.SUPER_ADMIN)
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.team.remove(tenantId, id);
  }
}
