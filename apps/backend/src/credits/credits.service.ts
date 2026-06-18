import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { CustomersService } from '../customers/customers.service';
import { CreditPaymentEntity } from './credit-payment.entity';
import { CreditEntity } from './credit.entity';
import {
  applyPayment,
  balanceMinor,
  creditStatus,
  isOverdue,
} from './domain/credit-math';
import { AddPaymentDto, CreateCreditDto } from './dto/credit.dto';

export interface CreditView {
  id: string;
  customerId: string;
  saleId?: string | null;
  currency: string;
  principalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  dueDate: string;
  status: string;
  overdue: boolean;
}

@Injectable()
export class CreditsService {
  constructor(
    @InjectRepository(CreditEntity)
    private readonly credits: Repository<CreditEntity>,
    @InjectRepository(CreditPaymentEntity)
    private readonly payments: Repository<CreditPaymentEntity>,
    private readonly customers: CustomersService,
    private readonly dataSource: DataSource,
  ) {}

  private toView(c: CreditEntity, now = new Date()): CreditView {
    return {
      id: c.id,
      customerId: c.customerId,
      saleId: c.saleId ?? null,
      currency: c.currency,
      principalMinor: c.principalMinor,
      paidMinor: c.paidMinor,
      balanceMinor: balanceMinor(c.principalMinor, c.paidMinor),
      dueDate: c.dueDate,
      status: c.status,
      overdue: isOverdue(c.status, new Date(c.dueDate), now),
    };
  }

  async create(tenantId: string, dto: CreateCreditDto): Promise<CreditView> {
    await this.customers.findOne(tenantId, dto.customerId); // 404 si hors tenant
    const entity = this.credits.create({
      id: randomUUID(),
      tenantId,
      customerId: dto.customerId,
      saleId: dto.saleId ?? null,
      currency: dto.currency ?? 'USD',
      principalMinor: dto.principalMinor,
      paidMinor: 0,
      dueDate: dto.dueDate.slice(0, 10),
      status: creditStatus(dto.principalMinor, 0),
    });
    const saved = await this.credits.save(entity);
    return this.toView(saved);
  }

  async findAll(
    tenantId: string,
    filters: { customerId?: string; overdue?: boolean } = {},
  ): Promise<CreditView[]> {
    const where: Record<string, unknown> = { tenantId };
    if (filters.customerId) {
      where.customerId = filters.customerId;
    }
    const rows = await this.credits.find({ where, order: { createdAt: 'DESC' } });
    const now = new Date();
    let views = rows.map((c) => this.toView(c, now));
    if (filters.overdue) {
      views = views.filter((v) => v.overdue);
    }
    return views;
  }

  async findOne(tenantId: string, id: string): Promise<CreditView> {
    const credit = await this.credits.findOne({ where: { id, tenantId } });
    if (!credit) {
      throw new NotFoundException(`Crédit introuvable: ${id}`);
    }
    return this.toView(credit);
  }

  async addPayment(tenantId: string, id: string, dto: AddPaymentDto): Promise<CreditView> {
    return this.dataSource.transaction(async (manager) => {
      const credit = await manager.findOne(CreditEntity, { where: { id, tenantId } });
      if (!credit) {
        throw new NotFoundException(`Crédit introuvable: ${id}`);
      }

      let outcome;
      try {
        outcome = applyPayment(credit.principalMinor, credit.paidMinor, dto.amountMinor);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }

      credit.paidMinor = outcome.paidMinor;
      credit.status = outcome.status;
      await manager.save(credit);

      await manager.save(
        manager.create(CreditPaymentEntity, {
          id: randomUUID(),
          tenantId,
          creditId: credit.id,
          amountMinor: dto.amountMinor,
          method: dto.method ?? null,
        }),
      );

      return this.toView(credit);
    });
  }
}
