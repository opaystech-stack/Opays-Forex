import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { MoreThan, Repository } from 'typeorm';
import { CustomerEntity } from '../customers/customer.entity';
import { ProductEntity } from '../products/product.entity';
import { SaleLineEntity } from '../sales/sale-line.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockMovementEntity } from '../stock/stock-movement.entity';
import { SyncChangeDto, SyncPushDto } from './dto/sync.dto';
import { mergeRecords } from './domain/merge';

export type SyncStatus = 'applied' | 'skipped' | 'conflict';

export interface SyncChangeResult {
  id: string;
  entity: string;
  status: SyncStatus;
  conflictedFields?: string[];
  needsReview?: boolean;
}

@Injectable()
export class SyncService {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SaleLineEntity)
    private readonly saleLines: Repository<SaleLineEntity>,
    @InjectRepository(StockMovementEntity)
    private readonly movements: Repository<StockMovementEntity>,
  ) {}

  async push(tenantId: string, dto: SyncPushDto) {
    const results: SyncChangeResult[] = [];
    for (const change of dto.changes) {
      const updatedAt = new Date(change.updatedAt);
      switch (change.entity) {
        case 'product':
          results.push(await this.upsertProduct(tenantId, change, updatedAt));
          break;
        case 'customer':
          results.push(await this.upsertCustomer(tenantId, change, updatedAt));
          break;
        case 'sale':
          results.push(await this.insertSale(tenantId, change));
          break;
        case 'stock_movement':
          results.push(await this.insertMovement(tenantId, change));
          break;
      }
    }
    return { serverTime: new Date().toISOString(), results };
  }

  private async upsertProduct(
    tenantId: string,
    change: SyncChangeDto,
    updatedAt: Date,
  ): Promise<SyncChangeResult> {
    const d = change.data;
    const existing = await this.products.findOne({ where: { id: change.id, tenantId } });
    if (!existing) {
      await this.products.save(
        this.products.create({
          id: change.id,
          tenantId,
          sku: d.sku ?? `SYNC-${change.id.slice(0, 8).toUpperCase()}`,
          name: d.name,
          description: d.description ?? null,
          category: d.category ?? null,
          sellingPriceMinor: d.sellingPriceMinor ?? 0,
          currency: d.currency ?? 'USD',
          barcode: d.barcode ?? null,
          lowStockThreshold: d.lowStockThreshold ?? 0,
        }),
      );
      return { id: change.id, entity: 'product', status: 'applied' };
    }
    const fields: (keyof ProductEntity)[] = [
      'name',
      'description',
      'category',
      'sellingPriceMinor',
      'currency',
      'barcode',
      'lowStockThreshold',
    ];
    const { merged, conflictedFields } = mergeRecords(
      existing,
      d,
      fields,
      existing.updatedAt,
      updatedAt,
    );
    Object.assign(existing, merged);
    await this.products.save(existing);
    return {
      id: change.id,
      entity: 'product',
      status: conflictedFields.length ? 'conflict' : 'applied',
      conflictedFields: conflictedFields.length ? conflictedFields : undefined,
    };
  }

  private async upsertCustomer(
    tenantId: string,
    change: SyncChangeDto,
    updatedAt: Date,
  ): Promise<SyncChangeResult> {
    const d = change.data;
    const existing = await this.customers.findOne({ where: { id: change.id, tenantId } });
    if (!existing) {
      await this.customers.save(
        this.customers.create({
          id: change.id,
          tenantId,
          name: d.name,
          phone: d.phone ?? null,
          note: d.note ?? null,
        }),
      );
      return { id: change.id, entity: 'customer', status: 'applied' };
    }
    const fields: (keyof CustomerEntity)[] = ['name', 'phone', 'note'];
    const { merged, conflictedFields } = mergeRecords(
      existing,
      d,
      fields,
      existing.updatedAt,
      updatedAt,
    );
    Object.assign(existing, merged);
    await this.customers.save(existing);
    return {
      id: change.id,
      entity: 'customer',
      status: conflictedFields.length ? 'conflict' : 'applied',
      conflictedFields: conflictedFields.length ? conflictedFields : undefined,
    };
  }

  // Ventes : conserver les deux → insertion idempotente par id.
  private async insertSale(tenantId: string, change: SyncChangeDto): Promise<SyncChangeResult> {
    const existing = await this.sales.findOne({ where: { id: change.id, tenantId } });
    if (existing) {
      return { id: change.id, entity: 'sale', status: 'skipped' };
    }
    const d = change.data;
    const saleId = change.id;
    const sale = this.sales.create({
      id: saleId,
      tenantId,
      customerId: d.customerId ?? null,
      currency: d.currency ?? 'USD',
      subtotalMinor: d.subtotalMinor ?? 0,
      discountMinor: d.discountMinor ?? 0,
      totalMinor: d.totalMinor ?? 0,
      lines: (d.lines ?? []).map((l: any) =>
        this.saleLines.create({
          id: l.id ?? randomUUID(),
          tenantId,
          saleId,
          productId: l.productId,
          quantity: l.quantity,
          unitPriceMinor: l.unitPriceMinor,
          lineDiscountMinor: l.lineDiscountMinor ?? 0,
          lineTotalMinor: l.lineTotalMinor ?? 0,
        }),
      ),
    });
    await this.sales.save(sale);
    return { id: change.id, entity: 'sale', status: 'applied' };
  }

  // Mouvements de stock : conserver les deux → insertion idempotente par id.
  private async insertMovement(
    tenantId: string,
    change: SyncChangeDto,
  ): Promise<SyncChangeResult> {
    const existing = await this.movements.findOne({ where: { id: change.id, tenantId } });
    if (existing) {
      return { id: change.id, entity: 'stock_movement', status: 'skipped' };
    }
    const d = change.data;
    await this.movements.save(
      this.movements.create({
        id: change.id,
        tenantId,
        productId: d.productId,
        type: d.type,
        quantity: d.quantity,
        unitCostMinor: d.unitCostMinor ?? null,
        reason: d.reason ?? null,
        saleId: d.saleId ?? null,
      }),
    );
    return {
      id: change.id,
      entity: 'stock_movement',
      status: 'applied',
      needsReview: d.type === 'ADJUSTMENT', // ajustement → revue (last-write-wins + alerte)
    };
  }

  async pull(tenantId: string, since?: string) {
    const sinceDate = since ? new Date(since) : new Date(0);
    const [products, customers, sales, stockMovements] = await Promise.all([
      this.products.find({ where: { tenantId, updatedAt: MoreThan(sinceDate) } }),
      this.customers.find({ where: { tenantId, updatedAt: MoreThan(sinceDate) } }),
      this.sales.find({ where: { tenantId, createdAt: MoreThan(sinceDate) } }),
      this.movements.find({
        where: { tenantId, createdAt: MoreThan(sinceDate) },
        order: { seq: 'ASC' },
      }),
    ]);
    return {
      serverTime: new Date().toISOString(),
      products,
      customers,
      sales,
      stockMovements,
    };
  }
}
