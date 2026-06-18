import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { CustomerEntity } from '../customers/customer.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockService } from '../stock/stock.service';
import { WhatsAppFunnelService } from '../whatsapp/whatsapp-funnel.service';
import { AgentConfigEntity } from './agent-config.entity';
import { findInactiveCustomers, recommendReorderQty } from './domain/recommendations';

const DAY_MS = 24 * 60 * 60 * 1000;
const LEAD_TIME_DAYS = 28; // import Chine/Dubaï par défaut
const SAFETY_DAYS = 7;
const VELOCITY_WINDOW_DAYS = 30;
const INACTIVITY_DAYS = 30;

export interface AgentInfo {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
}

const AGENTS: Array<Omit<AgentInfo, 'enabled'>> = [
  {
    key: 'restock-advisor',
    name: 'Agent Conseiller',
    description: 'Suggère les quantités à réapprovisionner selon la vélocité de vente.',
  },
  {
    key: 'inactive-customers',
    name: 'Agent Commercial',
    description: 'Identifie les clients inactifs à relancer.',
  },
  {
    key: 'credit-recovery',
    name: 'Agent Recouvrement',
    description: 'Relance automatiquement les crédits clients en retard.',
  },
  {
    key: 'whatsapp-converter',
    name: 'Agent Convertisseur',
    description: 'Relance les commandes WhatsApp en attente pour augmenter la conversion.',
  },
];

@Injectable()
export class AgentsService {
  constructor(
    @InjectRepository(AgentConfigEntity)
    private readonly configs: Repository<AgentConfigEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
    private readonly stock: StockService,
    private readonly notifications: NotificationsService,
    private readonly whatsapp: WhatsAppFunnelService,
  ) {}

  private assertKnown(key: string): void {
    if (!AGENTS.some((a) => a.key === key)) {
      throw new BadRequestException(`Agent inconnu: ${key}`);
    }
  }

  async listAgents(tenantId: string): Promise<AgentInfo[]> {
    const rows = await this.configs.find({ where: { tenantId } });
    const disabled = new Map(rows.map((r) => [r.agentKey, r.enabled]));
    return AGENTS.map((a) => ({ ...a, enabled: disabled.get(a.key) ?? true }));
  }

  async isEnabled(tenantId: string, key: string): Promise<boolean> {
    const row = await this.configs.findOne({ where: { tenantId, agentKey: key } });
    return row?.enabled ?? true;
  }

  async toggle(tenantId: string, key: string, enabled: boolean): Promise<AgentInfo> {
    this.assertKnown(key);
    let row = await this.configs.findOne({ where: { tenantId, agentKey: key } });
    if (!row) {
      row = this.configs.create({ tenantId, agentKey: key, enabled });
    } else {
      row.enabled = enabled;
    }
    await this.configs.save(row);
    const info = AGENTS.find((a) => a.key === key)!;
    return { ...info, enabled };
  }

  async run(tenantId: string, key: string): Promise<Record<string, unknown>> {
    this.assertKnown(key);
    if (!(await this.isEnabled(tenantId, key))) {
      throw new ForbiddenException(`Agent désactivé: ${key}`);
    }
    switch (key) {
      case 'restock-advisor':
        return this.runRestockAdvisor(tenantId);
      case 'inactive-customers':
        return this.runInactiveCustomers(tenantId);
      case 'credit-recovery':
        return { agent: key, ...(await this.notifications.runCreditReminders(tenantId)) };
      case 'whatsapp-converter':
        return { agent: key, ...(await this.whatsapp.runConverter(tenantId)) };
      default:
        throw new BadRequestException(`Agent inconnu: ${key}`);
    }
  }

  private async runRestockAdvisor(tenantId: string): Promise<Record<string, unknown>> {
    const since = new Date(Date.now() - VELOCITY_WINDOW_DAYS * DAY_MS);
    const recentSales = await this.sales.find({
      where: { tenantId, createdAt: MoreThanOrEqual(since) },
    });
    const soldByProduct = new Map<string, number>();
    for (const sale of recentSales) {
      for (const line of sale.lines ?? []) {
        soldByProduct.set(line.productId, (soldByProduct.get(line.productId) ?? 0) + line.quantity);
      }
    }

    const products = await this.products.find({ where: { tenantId } });
    const recommendations: Array<Record<string, unknown>> = [];
    for (const product of products) {
      const sold = soldByProduct.get(product.id) ?? 0;
      const dailyVelocity = sold / VELOCITY_WINDOW_DAYS;
      const currentStock = await this.stock.getQuantity(tenantId, product.id);
      const qty = recommendReorderQty({
        dailyVelocity,
        currentStock,
        leadTimeDays: LEAD_TIME_DAYS,
        safetyDays: SAFETY_DAYS,
      });
      if (qty > 0) {
        recommendations.push({
          productId: product.id,
          name: product.name,
          currentStock,
          recommendedReorderQty: qty,
        });
      }
    }
    return { agent: 'restock-advisor', recommendations };
  }

  private async runInactiveCustomers(tenantId: string): Promise<Record<string, unknown>> {
    const customers = await this.customers.find({ where: { tenantId } });
    const sales = await this.sales.find({ where: { tenantId } });
    const lastPurchase = new Map<string, number>();
    for (const sale of sales) {
      if (!sale.customerId) continue;
      const t = new Date(sale.createdAt).getTime();
      lastPurchase.set(sale.customerId, Math.max(lastPurchase.get(sale.customerId) ?? 0, t));
    }
    const activities = customers.map((c) => ({
      id: c.id,
      name: c.name,
      lastPurchaseAt: lastPurchase.has(c.id) ? new Date(lastPurchase.get(c.id)!) : null,
    }));
    const inactive = findInactiveCustomers(activities, new Date(), INACTIVITY_DAYS);
    return {
      agent: 'inactive-customers',
      inactiveCustomers: inactive.map((c) => ({ id: c.id, name: c.name })),
    };
  }
}
