import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockService } from '../stock/stock.service';
import { forecastSales, ForecastResult } from './domain/forecast';

export interface DashboardView {
  todaySalesMinor: number;
  todaySalesCount: number;
  topProducts: Array<{ productId: string; name: string; quantity: number }>;
  lowStockCount: number;
}

export interface DailyPoint {
  date: string;
  totalMinor: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    private readonly stock: StockService,
  ) {}

  private dayKey(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  async dashboard(tenantId: string): Promise<DashboardView> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const todaySales = await this.sales.find({
      where: { tenantId, createdAt: MoreThanOrEqual(startOfDay) },
    });
    const todaySalesMinor = todaySales.reduce((s, x) => s + x.totalMinor, 0);

    // Top produits (30 derniers jours) par quantité vendue.
    const since = new Date(Date.now() - 30 * DAY_MS);
    const recentSales = await this.sales.find({
      where: { tenantId, createdAt: MoreThanOrEqual(since) },
    });
    const qtyByProduct = new Map<string, number>();
    for (const sale of recentSales) {
      for (const line of sale.lines ?? []) {
        qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) ?? 0) + line.quantity);
      }
    }
    const products = await this.products.find({ where: { tenantId } });
    const nameById = new Map(products.map((p) => [p.id, p.name]));
    const topProducts = [...qtyByProduct.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([productId, quantity]) => ({
        productId,
        name: nameById.get(productId) ?? productId,
        quantity,
      }));

    // Produits sous le seuil de stock.
    let lowStockCount = 0;
    for (const product of products) {
      if (product.lowStockThreshold > 0) {
        const qty = await this.stock.getQuantity(tenantId, product.id);
        if (qty <= product.lowStockThreshold) lowStockCount += 1;
      }
    }

    return {
      todaySalesMinor,
      todaySalesCount: todaySales.length,
      topProducts,
      lowStockCount,
    };
  }

  async salesByDay(tenantId: string, days: number): Promise<DailyPoint[]> {
    const window = Math.max(1, Math.min(days, 90));
    const now = new Date();
    const todayUtcMidnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    const startMs = todayUtcMidnight - (window - 1) * DAY_MS;
    const start = new Date(startMs);

    const sales = await this.sales.find({
      where: { tenantId, createdAt: MoreThanOrEqual(start) },
    });

    const totals = new Map<string, number>();
    for (const sale of sales) {
      const key = this.dayKey(new Date(sale.createdAt));
      totals.set(key, (totals.get(key) ?? 0) + sale.totalMinor);
    }

    const series: DailyPoint[] = [];
    for (let i = 0; i < window; i++) {
      const key = this.dayKey(new Date(startMs + i * DAY_MS));
      series.push({ date: key, totalMinor: totals.get(key) ?? 0 });
    }
    return series;
  }

  async forecast(tenantId: string, days: number): Promise<ForecastResult & { horizon: number }> {
    const horizon = Math.max(1, Math.min(days, 30));
    const history = await this.salesByDay(tenantId, 14);
    const result = forecastSales(history.map((p) => p.totalMinor), horizon);
    return { ...result, horizon };
  }
}
