import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { EntityManager, FindOptionsWhere, IsNull, Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { CreateMovementDto } from './dto/create-movement.dto';
import {
  currentQuantity,
  InventoryMovement,
  MovementType,
  valuate,
  ValuationMethod,
} from './domain/valuation';
import { StockMovementEntity } from './stock-movement.entity';

export interface StockSummary {
  productId: string;
  storeId?: string | null;
  quantity: number;
  method: ValuationMethod;
  remainingValueMinor: number;
  avgUnitCostMinor: number;
  cogsMinor: number;
}

export interface RecordMovementTxParams {
  tenantId: string;
  productId: string;
  storeId?: string | null;
  type: MovementType;
  quantity: number;
  unitCostMinor?: number | null;
  reason?: string | null;
  saleId?: string | null;
}

export interface BulkBreakResult {
  /** Nombre d'unités de gros consommées pour le déconditionnement. */
  wholesaleUnitsConsumed: number;
  /** Nombre d'unités de détail produites par le déconditionnement. */
  retailUnitsAdded: number;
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

  private where(
    tenantId: string,
    productId: string,
    storeId?: string | null,
  ): FindOptionsWhere<StockMovementEntity> {
    const w: FindOptionsWhere<StockMovementEntity> = { tenantId, productId };
    if (storeId !== undefined) {
      w.storeId = storeId === null ? IsNull() : storeId;
    }
    return w;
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

  async getMovements(
    tenantId: string,
    productId: string,
    storeId?: string | null,
  ): Promise<StockMovementEntity[]> {
    return this.repo.find({ where: this.where(tenantId, productId, storeId), order: { seq: 'DESC' } });
  }

  /** Mouvements récents du tenant (tous produits), pour la timeline globale de stock. */
  async recentMovements(
    tenantId: string,
    storeId?: string | null,
  ): Promise<StockMovementEntity[]> {
    const where: FindOptionsWhere<StockMovementEntity> = { tenantId };
    if (storeId !== undefined) {
      where.storeId = storeId === null ? IsNull() : storeId;
    }
    return this.repo.find({ where, order: { seq: 'DESC' }, take: 200 });
  }

  async getQuantity(tenantId: string, productId: string, storeId?: string | null): Promise<number> {
    const rows = await this.repo.find({
      where: this.where(tenantId, productId, storeId),
      order: { seq: 'ASC' },
    });
    return currentQuantity(this.toDomain(rows));
  }

  async getStockSummary(
    tenantId: string,
    productId: string,
    method: ValuationMethod = 'cmup',
    storeId?: string | null,
  ): Promise<StockSummary> {
    const rows = await this.repo.find({
      where: this.where(tenantId, productId, storeId),
      order: { seq: 'ASC' },
    });
    const v = valuate(this.toDomain(rows), method);
    return {
      productId,
      storeId,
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
      const available = await this.getQuantity(tenantId, dto.productId, dto.storeId ?? undefined);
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
      storeId: dto.storeId ?? null,
      type: dto.type,
      quantity: dto.quantity,
      unitCostMinor: dto.unitCostMinor ?? null,
      reason: dto.reason ?? null,
    });
    return this.repo.save(entity);
  }

  // ---- Helpers transactionnels (utilisés par ventes et transferts) ----

  async getQuantityTx(
    manager: EntityManager,
    tenantId: string,
    productId: string,
    storeId?: string | null,
  ): Promise<number> {
    const rows = await manager.find(StockMovementEntity, {
      where: this.where(tenantId, productId, storeId),
      order: { seq: 'ASC' },
    });
    return currentQuantity(this.toDomain(rows));
  }

  async getAvgUnitCostTx(
    manager: EntityManager,
    tenantId: string,
    productId: string,
    storeId?: string | null,
  ): Promise<number> {
    const rows = await manager.find(StockMovementEntity, {
      where: this.where(tenantId, productId, storeId),
      order: { seq: 'ASC' },
    });
    return valuate(this.toDomain(rows), 'cmup').avgUnitCostMinor;
  }

  async recordMovementTx(
    manager: EntityManager,
    params: RecordMovementTxParams,
  ): Promise<void> {
    const entity = manager.create(StockMovementEntity, {
      id: randomUUID(),
      tenantId: params.tenantId,
      productId: params.productId,
      storeId: params.storeId ?? null,
      type: params.type,
      quantity: params.quantity,
      unitCostMinor: params.unitCostMinor ?? null,
      reason: params.reason ?? null,
      saleId: params.saleId ?? null,
    });
    await manager.save(entity);
  }

  /** Sortie liée à une vente (conserve la signature simple utilisée par SalesService). */
  async recordSaleOut(
    manager: EntityManager,
    tenantId: string,
    productId: string,
    quantity: number,
    saleId: string,
    storeId?: string | null,
  ): Promise<void> {
    await this.recordMovementTx(manager, {
      tenantId,
      productId,
      storeId: storeId ?? null,
      type: 'OUT',
      quantity,
      reason: 'Vente',
      saleId,
    });
  }

  /**
   * Déconditionnement automatique (bulk-break) pour les produits en mode MIXTE/GROS.
   *
   * Logique :
   *  1. Si le stock de détail est suffisant, ne fait rien (wholesaleUnitsConsumed = 0).
   *  2. Sinon, calcule le manque en détail et le nombre d'unités de gros nécessaires
   *     pour le combler (arrondi supérieur à l'unité de gros).
   *  3. Vérifie que le stock de gros le permet.
   *  4. Enregistre en transaction :
   *     - OUT gros : -N unités de gros ;
   *     - IN détail : +N * conversionFactor unités de détail.
   *  5. Retourne le nombre d'unités de gros consommées et de détail produites.
   *
   * Utilisé par SalesService avant de décrémenter le stock de détail.
   */
  async autoBulkBreak(
    manager: EntityManager,
    tenantId: string,
    product: ProductEntity,
    requestedRetailQty: number,
    storeId?: string | null,
  ): Promise<BulkBreakResult> {
    const conversionFactor = product.conversionFactor ?? 0;
    if (!conversionFactor || conversionFactor <= 0) {
      return { wholesaleUnitsConsumed: 0, retailUnitsAdded: 0 };
    }

    const availableRetail = await this.getQuantityTx(manager, tenantId, product.id, storeId);
    if (availableRetail >= requestedRetailQty) {
      return { wholesaleUnitsConsumed: 0, retailUnitsAdded: 0 };
    }

    const missingRetail = requestedRetailQty - availableRetail;
    const wholesaleUnitsNeeded = Math.ceil(missingRetail / conversionFactor);

    const availableWholesale = await this.getQuantityTx(
      manager,
      tenantId,
      `${product.id}:wholesale`,
      storeId,
    );

    if (availableWholesale < wholesaleUnitsNeeded) {
      throw new BadRequestException(
        `Stock gros insuffisant pour le déconditionnement de ${product.name}: ` +
          `disponible ${availableWholesale} ${product.wholesaleUnit ?? 'gros'}, ` +
          `demandé ${wholesaleUnitsNeeded}`,
      );
    }

    const retailUnitsAdded = wholesaleUnitsNeeded * conversionFactor;

    await this.recordMovementTx(manager, {
      tenantId,
      productId: `${product.id}:wholesale`,
      storeId,
      type: 'OUT',
      quantity: wholesaleUnitsNeeded,
      reason: `Déconditionnement automatique pour vente ${product.name}`,
    });

    await this.recordMovementTx(manager, {
      tenantId,
      productId: product.id,
      storeId,
      type: 'IN',
      quantity: retailUnitsAdded,
      unitCostMinor: 0,
      reason: `Déconditionnement automatique ${product.wholesaleUnit ?? 'gros'} → ${product.retailUnit ?? 'détail'}`,
    });

    return { wholesaleUnitsConsumed: wholesaleUnitsNeeded, retailUnitsAdded };
  }
}
