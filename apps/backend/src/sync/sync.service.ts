import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { In, MoreThan, Repository } from 'typeorm';
import { CustomerEntity } from '../customers/customer.entity';
import { ProductEntity } from '../products/product.entity';
import { SaleLineEntity } from '../sales/sale-line.entity';
import { SaleEntity } from '../sales/sale.entity';
import { computeSale } from '../sales/domain/sale-calculator';
import { Currency } from '../common/domain/money';
import { StockMovementEntity } from '../stock/stock-movement.entity';
import { ExpensesService } from '../expenses/expenses.service';
import { SyncChangeDto, SyncPushDto } from './dto/sync.dto';
import { mergeRecords } from './domain/merge';

export type SyncStatus = 'applied' | 'skipped' | 'conflict' | 'rejected';

export interface SyncChangeResult {
  id: string;
  entity: string;
  status: SyncStatus;
  conflictedFields?: string[];
  needsReview?: boolean;
  reason?: string;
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
    private readonly expensesService: ExpensesService,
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
        case 'expense':
          // Réception d'une Depense (R1.3/R1.4) : insertion idempotente, scopée au tenant du token.
          results.push(await this.expensesService.applyFromSync(tenantId, change));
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

  /** Vérifie que tous les identifiants produits appartiennent bien au tenant. */
  private async ownedProductIds(tenantId: string, ids: string[]): Promise<Set<string>> {
    const unique = [...new Set(ids)].filter(Boolean);
    if (unique.length === 0) return new Set();
    const rows = await this.products.find({
      where: { id: In(unique), tenantId },
      select: ['id'],
    });
    return new Set(rows.map((r) => r.id));
  }

  // Ventes : conserver les deux → insertion idempotente par id.
  // Durcissement : on ne fait JAMAIS confiance aux montants du client. On valide l'appartenance
  // des produits au tenant et on RECALCULE les totaux côté serveur (anti-fraude / intégrité OHADA).
  private async insertSale(tenantId: string, change: SyncChangeDto): Promise<SyncChangeResult> {
    const existing = await this.sales.findOne({ where: { id: change.id, tenantId } });
    if (existing) {
      return { id: change.id, entity: 'sale', status: 'skipped' };
    }
    const d = change.data;
    const rawLines: any[] = Array.isArray(d.lines) ? d.lines : [];
    if (rawLines.length === 0) {
      return { id: change.id, entity: 'sale', status: 'rejected', reason: 'Vente sans ligne' };
    }

    // 1) Toutes les lignes doivent référencer un produit DU TENANT.
    const owned = await this.ownedProductIds(
      tenantId,
      rawLines.map((l) => l?.productId),
    );
    const foreign = rawLines.find((l) => !owned.has(l?.productId));
    if (foreign) {
      return {
        id: change.id,
        entity: 'sale',
        status: 'rejected',
        reason: `Produit hors tenant ou inconnu: ${foreign?.productId}`,
      };
    }

    // 2) Recalcul autoritatif des totaux (les valeurs client sont ignorées).
    const currency = (d.currency ?? 'USD') as Currency;
    let computed;
    try {
      computed = computeSale({
        currency,
        discountMinor: d.discountMinor ?? 0,
        lines: rawLines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitPriceMinor: l.unitPriceMinor,
          lineDiscountMinor: l.lineDiscountMinor ?? 0,
        })),
      });
    } catch (e) {
      return {
        id: change.id,
        entity: 'sale',
        status: 'rejected',
        reason: `Vente invalide: ${(e as Error).message}`,
      };
    }

    const saleId = change.id;
    // Détecte une tentative de falsification (les totaux client divergent du recalcul serveur).
    const tampered =
      (d.totalMinor !== undefined && d.totalMinor !== computed.totalMinor) ||
      (d.subtotalMinor !== undefined && d.subtotalMinor !== computed.subtotalMinor);

    const sale = this.sales.create({
      id: saleId,
      tenantId,
      customerId: d.customerId ?? null,
      currency: computed.currency,
      subtotalMinor: computed.subtotalMinor,
      discountMinor: computed.discountMinor,
      totalMinor: computed.totalMinor,
      lines: computed.lines.map((l) =>
        this.saleLines.create({
          id: randomUUID(),
          tenantId,
          saleId,
          productId: l.productId,
          quantity: l.quantity,
          unitPriceMinor: l.unitPriceMinor,
          lineDiscountMinor: l.lineDiscountMinor,
          lineTotalMinor: l.lineTotalMinor,
        }),
      ),
    });
    await this.sales.save(sale);
    return {
      id: change.id,
      entity: 'sale',
      status: 'applied',
      needsReview: tampered ? true : undefined,
      reason: tampered ? 'Totaux client divergents — recalculés côté serveur' : undefined,
    };
  }

  // Mouvements de stock : conserver les deux → insertion idempotente par id.
  // Durcissement : le produit doit appartenir au tenant ; type et quantité validés.
  private async insertMovement(
    tenantId: string,
    change: SyncChangeDto,
  ): Promise<SyncChangeResult> {
    const existing = await this.movements.findOne({ where: { id: change.id, tenantId } });
    if (existing) {
      return { id: change.id, entity: 'stock_movement', status: 'skipped' };
    }
    const d = change.data;

    if (!['IN', 'OUT', 'ADJUSTMENT'].includes(d.type)) {
      return {
        id: change.id,
        entity: 'stock_movement',
        status: 'rejected',
        reason: `Type de mouvement invalide: ${d.type}`,
      };
    }
    if (!Number.isInteger(d.quantity) || d.quantity === 0) {
      return {
        id: change.id,
        entity: 'stock_movement',
        status: 'rejected',
        reason: 'Quantité de mouvement invalide',
      };
    }
    const owned = await this.ownedProductIds(tenantId, [d.productId]);
    if (!owned.has(d.productId)) {
      return {
        id: change.id,
        entity: 'stock_movement',
        status: 'rejected',
        reason: `Produit hors tenant ou inconnu: ${d.productId}`,
      };
    }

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
      needsReview: d.type === 'ADJUSTMENT' || (d.type === 'IN' && d.unitCostMinor == null),
    };
  }

  async pull(tenantId: string, since?: string) {
    const sinceDate = since ? new Date(since) : new Date(0);
    const [products, customers, sales, stockMovements, expenses] = await Promise.all([
      this.products.find({ where: { tenantId, updatedAt: MoreThan(sinceDate) } }),
      this.customers.find({ where: { tenantId, updatedAt: MoreThan(sinceDate) } }),
      this.sales.find({ where: { tenantId, createdAt: MoreThan(sinceDate) } }),
      this.movements.find({
        where: { tenantId, createdAt: MoreThan(sinceDate) },
        order: { seq: 'ASC' },
      }),
      this.expensesService.pull(tenantId, sinceDate),
    ]);
    return {
      serverTime: new Date().toISOString(),
      products,
      customers,
      sales,
      stockMovements,
      expenses,
    };
  }
}
