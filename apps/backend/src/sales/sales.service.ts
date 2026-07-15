import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { Currency } from '../common/domain/money';
import { ProductEntity } from '../products/product.entity';
import { StockService } from '../stock/stock.service';
import { computeSale, SaleLineInput } from './domain/sale-calculator';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SaleLineEntity } from './sale-line.entity';
import { SaleEntity } from './sale.entity';

@Injectable()
export class SalesService {
  constructor(
    @InjectRepository(SaleEntity)
    private readonly salesRepo: Repository<SaleEntity>,
    @InjectRepository(ProductEntity)
    private readonly productsRepo: Repository<ProductEntity>,
    private readonly stock: StockService,
    private readonly dataSource: DataSource,
    private readonly events: EventEmitter2,
  ) {}

  async create(tenantId: string, dto: CreateSaleDto): Promise<SaleEntity> {
    const currency = (dto.currency ?? 'USD') as Currency;
    const storeId = dto.storeId ?? null;

    // 1. Vérifier l'existence (DANS LE TENANT) et la cohérence de devise des produits.
    const productIds = [...new Set(dto.lines.map((l) => l.productId))];
    const products = await this.productsRepo.find({
      where: { id: In(productIds), tenantId },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const id of productIds) {
      const product = byId.get(id);
      if (!product) {
        throw new NotFoundException(`Produit introuvable: ${id}`);
      }
      if (product.currency !== currency) {
        throw new BadRequestException(
          `Incohérence de devise pour le produit ${id}: ${product.currency} vs ${currency}`,
        );
      }
    }

    // 2. Calcul des totaux (logique pure).
    const lines: SaleLineInput[] = dto.lines.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      lineDiscountMinor: l.lineDiscountMinor,
    }));
    const computed = computeSale({ currency, lines, discountMinor: dto.discountMinor });

    // 3. Persistance atomique : vente + lignes + mouvements de stock OUT.
    const savedSale = await this.dataSource.transaction(async (manager) => {
      const requested = new Map<string, number>();
      for (const l of computed.lines) {
        requested.set(l.productId, (requested.get(l.productId) ?? 0) + l.quantity);
      }
      // 3. Déconditionnement automatique pour les produits MIXTE/GROS avant la sortie de stock.
      for (const [productId, qty] of requested) {
        const product = byId.get(productId);
        if (product && (product.sellingMode === 'MIXTE' || product.sellingMode === 'DETAIL')) {
          await this.stock.autoBulkBreak(manager, tenantId, product, qty, storeId ?? undefined);
        }
      }

      for (const [productId, qty] of requested) {
        const available = await this.stock.getQuantityTx(
          manager,
          tenantId,
          productId,
          storeId ?? undefined,
        );
        if (available < qty) {
          throw new BadRequestException(
            `Stock insuffisant pour ${productId}: disponible ${available}, demandé ${qty}`,
          );
        }
      }

      const saleId = randomUUID();
      const sale = manager.create(SaleEntity, {
        id: saleId,
        tenantId,
        storeId,
        customerId: dto.customerId ?? null,
        currency: computed.currency,
        subtotalMinor: computed.subtotalMinor,
        discountMinor: computed.discountMinor,
        totalMinor: computed.totalMinor,
        lines: computed.lines.map((l) =>
          manager.create(SaleLineEntity, {
            id: randomUUID(),
            saleId,
            tenantId,
            productId: l.productId,
            quantity: l.quantity,
            unitPriceMinor: l.unitPriceMinor,
            lineDiscountMinor: l.lineDiscountMinor,
            lineTotalMinor: l.lineTotalMinor,
          }),
        ),
      });
      const saved = await manager.save(sale);

      for (const [productId, qty] of requested) {
        await this.stock.recordSaleOut(manager, tenantId, productId, qty, saleId, storeId);
      }

      return saved;
    });

    // Notification découplée (événementielle) — n'échoue jamais la vente.
    await this.events.emitAsync('sale.created', { tenantId, saleId: savedSale.id });
    return savedSale;
  }

  findAll(tenantId: string): Promise<SaleEntity[]> {
    return this.salesRepo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async findOne(tenantId: string, id: string): Promise<SaleEntity> {
    const sale = await this.salesRepo.findOne({ where: { id, tenantId } });
    if (!sale) {
      throw new NotFoundException(`Vente introuvable: ${id}`);
    }
    return sale;
  }

  /**
   * Annule une vente : supprime la vente et annule les mouvements de stock OUT associés
   * (les remet en stock via des mouvements IN de compensation).
   */
  async cancel(tenantId: string, id: string): Promise<void> {
    const sale = await this.findOne(tenantId, id);
    // Annule chaque ligne : un mouvement IN de compensation par produit.
    const compensations = new Map<string, number>();
    sale.lines.forEach((l) => {
      compensations.set(l.productId, (compensations.get(l.productId) ?? 0) + l.quantity);
    });
    for (const [productId, qty] of compensations) {
      await this.stock.recordMovement(tenantId, {
        productId,
        type: 'IN',
        quantity: qty,
        reason: `Annulation vente ${id}`,
      });
    }
    await this.salesRepo.remove(sale);
  }
}
