import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CustomerEntity } from './customer.entity';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(CustomerEntity)
    private readonly repo: Repository<CustomerEntity>,
  ) {}

  create(tenantId: string, dto: CreateCustomerDto): Promise<CustomerEntity> {
    const entity = this.repo.create({
      id: randomUUID(),
      tenantId,
      name: dto.name,
      phone: dto.phone ?? null,
      note: dto.note ?? null,
    });
    return this.repo.save(entity);
  }

  findAll(tenantId: string): Promise<CustomerEntity[]> {
    return this.repo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async findOne(tenantId: string, id: string): Promise<CustomerEntity> {
    const customer = await this.repo.findOne({ where: { id, tenantId } });
    if (!customer) {
      throw new NotFoundException(`Client introuvable: ${id}`);
    }
    return customer;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateCustomerDto,
  ): Promise<CustomerEntity> {
    const customer = await this.findOne(tenantId, id);
    Object.assign(customer, dto);
    return this.repo.save(customer);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const customer = await this.findOne(tenantId, id);
    await this.repo.remove(customer);
  }
}
