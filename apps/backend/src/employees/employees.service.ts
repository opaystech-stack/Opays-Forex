import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { StoresService } from '../stores/stores.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { EmployeeEntity } from './employee.entity';

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(EmployeeEntity)
    private readonly repo: Repository<EmployeeEntity>,
    private readonly stores: StoresService,
  ) {}

  async create(tenantId: string, dto: CreateEmployeeDto): Promise<EmployeeEntity> {
    if (dto.storeId) {
      await this.stores.findOne(tenantId, dto.storeId); // 404 si magasin hors tenant
    }
    return this.repo.save(
      this.repo.create({
        id: randomUUID(),
        tenantId,
        name: dto.name,
        position: dto.position,
        phone: dto.phone ?? null,
        storeId: dto.storeId ?? null,
        salaryMinor: dto.salaryMinor ?? null,
        commissionRateBps: dto.commissionRateBps ?? null,
        active: true,
      }),
    );
  }

  findAll(tenantId: string): Promise<EmployeeEntity[]> {
    return this.repo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async findOne(tenantId: string, id: string): Promise<EmployeeEntity> {
    const employee = await this.repo.findOne({ where: { id, tenantId } });
    if (!employee) {
      throw new NotFoundException(`Employé introuvable: ${id}`);
    }
    return employee;
  }

  async update(tenantId: string, id: string, dto: UpdateEmployeeDto): Promise<EmployeeEntity> {
    const employee = await this.findOne(tenantId, id);
    if (dto.storeId) {
      await this.stores.findOne(tenantId, dto.storeId);
    }
    Object.assign(employee, dto);
    return this.repo.save(employee);
  }
}
