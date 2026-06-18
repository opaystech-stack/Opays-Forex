import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { CreateMovementDto } from './dto/create-movement.dto';
import {
  currentQuantity,
  InventoryMovement,
  valuate,
  ValuationMethod,
} from './domain/valuation';
import { StockMovementEntity } from './stock-movement.entity';

export interface StockSummary {
  productId: string;
  quantity: number;
  method: ValuationMethod;
  remainingValueMinor: number;
  avgUnitCostMinor: number;
  cogsMinor: number;
}

@Injectable()
export class StockService {
  constructor(
    @InjectRepository(StockMovementEntity)
    private readonly repo: Repository<StockMovementEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
  ) {}

  private toDomain(rows: StockMovementEntity[]): InventoryMovement[] {
    return rows.map((r) => ({
      type: r.type,
      quantity: r.quantity,
      unitCostMinor: r.unitCostMinor ?? undefined,
    }));
  }

  private async assertProductInTenant(tenantId: string, productId: string): Promise<void> {
    const product = await this.products.findOne({ where: { id: productId, tenantId } });
    if (!product) {
      throw new NotFoundException(`Produit introuvable: ${productId}`);
    }
  }

  private validate(dto: CreateMovementDto): void {
    if (!Number.isInteger(dto.quantity) || dto.quantity === 0) {
      throw new BadRequestException('quantity doit être un entier non nul');
    }
    if (dto.type !== 'ADJUSTMENT' && dto.quantity <= 0) {
      throw new BadRequestException('quantity doit être > 0 pour IN/OUT');
    }
    if (dto.type === 'IN' && (dto.unitCostMinor == null || dto.unitCostMinor < 0)) {
      throw new BadRequestException('unitCostMinor (≥ 0) est requis pour une entrée (IN)');
    }
  }

  async getMovements(tenantId: string, productId: string): Promise<StockMovementEntity[]> {
    return this.repo.find({ where: { tenantId, productId }, order: { seq: 'ASC' } });
  }

  async getQuantity(tenantId: string, productId: string): Promise<number> {
    const rows = await this.getMovements(tenantId, productId);
    return currentQuantity(this.toDomain(rows));
  }

  async getStockSummary(
    tenantId: string,
    productId: string,
    method: ValuationMethod = 'cmup',
  ): Promise<StockSummary> {
    const rows = await this.getMovements(tenantId, productId);
    const v = valuate(this.toDomain(rows), method);
    return {
      productId,
      quantity: v.remainingQty,
      method,
      remainingValueMinor: v.remainingValueMinor,
      avgUnitCostMinor: v.avgUnitCostMinor,
      cogsMinor: v.cogsMinor,
    };
  }

  async recordMovement(tenantId: string, dto: CreateMovementDto): Promise<StockMovementEntity> {
    this.validate(dto);
    await this.assertProductInTenant(tenantId, dto.productId);

    if (dto.type === 'OUT' || (dto.type === 'ADJUSTMENT' && dto.quantity < 0)) {
      const available = await this.getQuantity(tenantId, dto.productId);
      if (available < Math.abs(dto.quantity)) {
        throw new BadRequestException(
          `Stock insuffisant pour ${dto.productId}: disponible ${available}, demandé ${Math.abs(dto.quantity)}`,
        );
      }
    }

    const entity = this.repo.create({
      id: randomUUID(),
      tenantId,
      productId: dto.productId,
      type: dto.type,
      quantity: dto.quantity,
      unitCostMinor: dto.unitCostMinor ?? null,
      reason: dto.reason ?? null,
    });
    return this.repo.save(entity);
  }

  /** Enregistre une sortie (OUT) liée à une vente, dans une transaction existante. */
  async recordSaleOut(
    manager: EntityManager,
    tenantId: string,
    productId: string,
    quantity: number,
    saleId: string,
  ): Promise<void> {
    const entity = manager.create(StockMovementEntity, {
      id: randomUUID(),
      tenantId,
      productId,
      type: 'OUT',
      quantity,
      reason: 'Vente',
      saleId,
    });
    await manager.save(entity);
  }

  /** Quantité courante calculée via un EntityManager transactionnel. */
  async getQuantityTx(
    manager: EntityManager,
    tenantId: string,
    productId: string,
  ): Promise<number> {
    const rows = await manager.find(StockMovementEntity, {
      where: { tenantId, productId },
      order: { seq: 'ASC' },
    });
    return currentQuantity(this.toDomain(rows));
  }
}
