import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { UserEntity } from '../auth/user.entity';
import { Role } from '../common/auth/roles.enum';
import { CreditsService } from '../credits/credits.service';
import { CustomerEntity } from '../customers/customer.entity';
import { ProductEntity } from '../products/product.entity';
import { SaleEntity } from '../sales/sale.entity';
import { StockService } from '../stock/stock.service';
import { StoreEntity } from '../stores/store.entity';
import {
  creditReminder,
  dailySummary,
  lowStockAlert,
  saleNotification,
} from './domain/templates';
import { NotificationEntity, NotificationKind } from './notification.entity';
import { WHATSAPP_PROVIDER, WhatsAppProvider } from './whatsapp/whatsapp-provider';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(WHATSAPP_PROVIDER)
    private readonly provider: WhatsAppProvider,
    @InjectRepository(NotificationEntity)
    private readonly outbox: Repository<NotificationEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    private readonly credits: CreditsService,
    private readonly stock: StockService,
  ) {}

  private async ownerPhone(tenantId: string): Promise<string | null> {
    const owner = await this.users.findOne({
      where: { tenantId, role: Role.PROPRIETAIRE },
    });
    return owner?.phone ?? null;
  }

  /** Envoie une notification au propriétaire du tenant (si numéro connu). */
  async notifyOwner(
    tenantId: string,
    kind: NotificationKind,
    body: string,
    relatedId?: string,
  ): Promise<void> {
    const to = await this.ownerPhone(tenantId);
    if (!to) return;
    await this.sendRaw(tenantId, to, kind, body, relatedId);
  }

  async sendRaw(
    tenantId: string,
    to: string,
    kind: NotificationKind,
    body: string,
    relatedId?: string,
  ): Promise<NotificationEntity> {
    let status: 'SENT' | 'FAILED' = 'SENT';
    let providerId: string | undefined;
    try {
      const res = await this.provider.send({ to, body });
      providerId = res.providerId;
    } catch (e) {
      status = 'FAILED';
      this.logger.warn(`Échec d'envoi WhatsApp à ${to}: ${(e as Error).message}`);
    }
    return this.outbox.save(
      this.outbox.create({
        id: randomUUID(),
        tenantId,
        toPhone: to,
        kind,
        body,
        status,
        relatedId: relatedId ?? null,
        providerId: providerId ?? null,
      }),
    );
  }

  /** Déclenché par l'événement `sale.created`. Ne doit jamais faire échouer la vente. */
  async notifySale(tenantId: string, saleId: string): Promise<void> {
    const sale = await this.sales.findOne({ where: { id: saleId, tenantId } });
    if (!sale) return;
    const to = await this.ownerPhone(tenantId);
    if (!to) return;

    let customerName: string | null = null;
    if (sale.customerId) {
      const customer = await this.customers.findOne({
        where: { id: sale.customerId, tenantId },
      });
      customerName = customer?.name ?? null;
    }

    await this.sendRaw(
      tenantId,
      to,
      'SALE',
      saleNotification({
        totalMinor: sale.totalMinor,
        currency: sale.currency,
        customerName,
      }),
      sale.id,
    );

    // Alerte stock faible par produit vendu (sous le seuil configuré).
    for (const line of sale.lines ?? []) {
      const product = await this.products.findOne({
        where: { id: line.productId, tenantId },
      });
      if (!product || product.lowStockThreshold <= 0) continue;
      const remaining = await this.stock.getQuantity(
        tenantId,
        line.productId,
        sale.storeId ?? undefined,
      );
      if (remaining <= product.lowStockThreshold) {
        await this.sendRaw(
          tenantId,
          to,
          'LOW_STOCK',
          lowStockAlert({
            productName: product.name,
            remaining,
            threshold: product.lowStockThreshold,
          }),
          product.id,
        );
      }
    }
  }

  /** Relance tous les crédits en retard du tenant (tonalité progressive). */
  async runCreditReminders(tenantId: string): Promise<{ sent: number }> {
    const overdue = await this.credits.findAll(tenantId, { overdue: true });
    const now = Date.now();
    let sent = 0;
    for (const credit of overdue) {
      const customer = await this.customers.findOne({
        where: { id: credit.customerId, tenantId },
      });
      if (!customer?.phone) continue;
      const daysOverdue = Math.max(
        0,
        Math.floor((now - new Date(credit.dueDate).getTime()) / DAY_MS),
      );
      await this.sendRaw(
        tenantId,
        customer.phone,
        'CREDIT_REMINDER',
        creditReminder({
          customerName: customer.name,
          amountMinor: credit.balanceMinor,
          currency: credit.currency,
          daysOverdue,
        }),
        credit.id,
      );
      sent += 1;
    }
    return { sent };
  }

  /** Résumé journalier des ventes par magasin, envoyé au propriétaire. */
  async runDailySummary(tenantId: string): Promise<{ sent: boolean }> {
    const to = await this.ownerPhone(tenantId);
    if (!to) return { sent: false };

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sales = await this.sales.find({
      where: { tenantId, createdAt: MoreThanOrEqual(startOfDay) },
    });

    const storeList = await this.stores.find({ where: { tenantId } });
    const nameById = new Map(storeList.map((s) => [s.id, s.name]));

    const totals = new Map<string, number>();
    let currency = 'USD';
    for (const sale of sales) {
      currency = sale.currency;
      const key = sale.storeId ?? 'sans-magasin';
      totals.set(key, (totals.get(key) ?? 0) + sale.totalMinor);
    }

    const perStore = [...totals.entries()].map(([storeId, totalMinor]) => ({
      name: storeId === 'sans-magasin' ? 'Sans magasin' : nameById.get(storeId) ?? storeId,
      totalMinor,
    }));

    const body = dailySummary({
      date: startOfDay.toISOString().slice(0, 10),
      currency,
      perStore,
    });
    await this.sendRaw(tenantId, to, 'DAILY_SUMMARY', body);
    return { sent: true };
  }

  listMessages(tenantId: string): Promise<NotificationEntity[]> {
    return this.outbox.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }
}
