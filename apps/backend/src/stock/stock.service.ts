import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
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
  ) {}

  private toDomain(rows: StockMovementEntity[]): InventoryMovement[] {
    return rows.map((r) => ({
      type: r.type,
      quantity: r.quantity,
      unitCostMinor: r.unitCostMinor ?? undefined,
    }));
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

  async getMovements(productId: string): Promise<StockMovementEntity[]> {
    return this.repo.find({
      where: { productId },
      order: { seq: 'ASC' },
    });
  }

  async getQuantity(productId: string): Promise<number> {
    const rows = await this.getMovements(productId);
    return currentQuantity(this.toDomain(rows));
  }

  async getStockSummary(
    productId: string,
    method: ValuationMethod = 'cmup',
  ): Promise<StockSummary> {
    const rows = await this.getMovements(productId);
    const movements = this.toDomain(rows);
    const v = valuate(movements, method);
    return {
      productId,
      quantity: v.remainingQty,
      method,
      remainingValueMinor: v.remainingValueMinor,
      avgUnitCostMinor: v.avgUnitCostMinor,
      cogsMinor: v.cogsMinor,
    };
  }

  async recordMovement(dto: CreateMovementDto): Promise<StockMovementEntity> {
    this.validate(dto);

    if (dto.type === 'OUT' || (dto.type === 'ADJUSTMENT' && dto.quantity < 0)) {
      const available = await this.getQuantity(dto.productId);
      if (available < Math.abs(dto.quantity)) {
        throw new BadRequestException(
          `Stock insuffisant pour ${dto.productId}: disponible ${available}, demandé ${Math.abs(dto.quantity)}`,
        );
      }
    }

    const entity = this.repo.create({
      id: randomUUID(),
      productId: dto.productId,
      type: dto.type,
      quantity: dto.quantity,
      unitCostMinor: dto.unitCostMinor ?? null,
      reason: dto.reason ?? null,
    });
    return this.repo.save(entity);
  }

  /**
   * Enregistre une sortie (OUT) liée à une vente, dans une transaction existante.
   * Utilisé par SalesService pour garantir l'atomicité vente + décrément de stock.
   */
  async recordSaleOut(
    manager: EntityManager,
    productId: string,
    quantity: number,
    saleId: string,
  ): Promise<void> {
    const entity = manager.create(StockMovementEntity, {
      id: randomUUID(),
      productId,
      type: 'OUT',
      quantity,
      reason: 'Vente',
      saleId,
    });
    await manager.save(entity);
  }

  /** Quantité courante calculée via un EntityManager transactionnel. */
  async getQuantityTx(manager: EntityManager, productId: string): Promise<number> {
    const rows = await manager.find(StockMovementEntity, {
      where: { productId },
      order: { seq: 'ASC' },
    });
    return currentQuantity(this.toDomain(rows));
  }
}
