import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { StockMovementEntity } from '../stock/stock-movement.entity';

/**
 * `ReplenishmentService` — alertes de seuil et suggestions de réapprovisionnement.
 *
 * Phase 5 : gate par `@RequiresFeature('stock_replenishment')`.
 * Calcule pour chaque produit la quantité disponible (somme algébrique des mouvements),
 * compare au `lowStockThreshold`, et génère une alerte si le seuil est atteint.
 */
export interface ReplenishmentAlert {
  productId: string;
  productName: string;
  sku: string;
  availableQuantity: number;
  lowStockThreshold: number;
  suggestedQuantity: number;
}

@Injectable()
export class ReplenishmentService {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(StockMovementEntity)
    private readonly movements: Repository<StockMovementEntity>,
  ) {}

  async getAlerts(tenantId: string): Promise<ReplenishmentAlert[]> {
    const products = await this.products.find({
      where: { tenantId },
    });

    const alerts: ReplenishmentAlert[] = [];

    for (const product of products) {
      if (product.lowStockThreshold <= 0) continue;

      const movements = await this.movements.find({
        where: { tenantId, productId: product.id },
        order: { createdAt: 'ASC' },
      });

      const available = movements.reduce((sum, m) => {
        if (m.type === 'IN') return sum + Math.abs(m.quantity);
        if (m.type === 'OUT') return sum - Math.abs(m.quantity);
        return sum + m.quantity; // ADJUSTMENT signé
      }, 0);

      if (available <= product.lowStockThreshold) {
        const suggested = Math.max(product.lowStockThreshold * 2 - available, product.lowStockThreshold);
        alerts.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          availableQuantity: available,
          lowStockThreshold: product.lowStockThreshold,
          suggestedQuantity: suggested,
        });
      }
    }

    return alerts;
  }
}