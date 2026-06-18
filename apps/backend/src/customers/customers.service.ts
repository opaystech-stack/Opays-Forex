import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CustomerEntity } from './customer.entity';
import { CreateCustomerDto } from './dto/create-customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(CustomerEntity)
    private readonly repo: Repository<CustomerEntity>,
  ) {}

  create(dto: CreateCustomerDto): Promise<CustomerEntity> {
    const entity = this.repo.create({
      id: randomUUID(),
      name: dto.name,
      phone: dto.phone ?? null,
      note: dto.note ?? null,
    });
    return this.repo.save(entity);
  }

  findAll(): Promise<CustomerEntity[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<CustomerEntity> {
    const customer = await this.repo.findOne({ where: { id } });
    if (!customer) {
      throw new NotFoundException(`Client introuvable: ${id}`);
    }
    return customer;
  }
}
