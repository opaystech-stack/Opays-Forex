import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { EmployeesService } from './employees.service';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  create(@TenantId() tenantId: string, @Body() dto: CreateEmployeeDto) {
    return this.employees.create(tenantId, dto);
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.employees.findAll(tenantId);
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.employees.findOne(tenantId, id);
  }

  @Patch(':id')
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employees.update(tenantId, id, dto);
  }
}
