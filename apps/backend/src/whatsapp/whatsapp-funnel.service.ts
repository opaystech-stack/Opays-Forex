import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { NotificationsService } from '../notifications/notifications.service';
import { ProductEntity } from '../products/product.entity';
import { SalesService } from '../sales/sales.service';
import { CatalogProduct, matchItems, MatchedItem, parseOrderItems } from './domain/order-parser';
import { InboundMessageDto } from './dto/whatsapp.dto';
import { WhatsAppOrderEntity, WhatsAppOrderStatus } from './whatsapp-order.entity';

@Injectable()
export class WhatsAppFunnelService {
  constructor(
    @InjectRepository(WhatsAppOrderEntity)
    private readonly orders: Repository<WhatsAppOrderEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    private readonly sales: SalesService,
    private readonly notifications: NotificationsService,
  ) {}

  async inbound(tenantId: string, dto: InboundMessageDto): Promise<WhatsAppOrderEntity> {
    const products = await this.products.find({ where: { tenantId } });
    const catalog: CatalogProduct[] = products.map((p) => ({
      id: p.id,
      name: p.name,
      sellingPriceMinor: p.sellingPriceMinor,
      currency: p.currency,
    }));

    const parsed = parseOrderItems(dto.message);
    const { items } = matchItems(parsed, catalog);
    const totalMinor = items.reduce((s, i) => s + i.unitPriceMinor * i.quantity, 0);
    const matchedProduct = products.find((p) => items.some((i) => i.productId === p.id));
    const currency = matchedProduct?.currency ?? 'USD';

    const order = await this.orders.save(
      this.orders.create({
        id: randomUUID(),
        tenantId,
        customerPhone: dto.customerPhone,
        rawMessage: dto.message,
        items,
        currency,
        totalMinor,
        status: 'DRAFT',
      }),
    );

    const matchedCount = items.filter((i) => i.matched).length;
    await this.notifications.notifyOwner(
      tenantId,
      'WHATSAPP_ORDER',
      `Nouvelle commande WhatsApp de ${dto.customerPhone} : ${matchedCount}/${items.length} article(s) reconnu(s). À confirmer.`,
      order.id,
    );

    return order;
  }

  /** Crée un brouillon à partir d'items déjà connus (ex. lien de commande public). */
  async createDraftFromItems(
    tenantId: string,
    params: {
      customerPhone: string;
      items: MatchedItem[];
      currency: string;
      rawMessage: string;
    },
  ): Promise<WhatsAppOrderEntity> {
    const totalMinor = params.items.reduce((s, i) => s + i.unitPriceMinor * i.quantity, 0);
    const order = await this.orders.save(
      this.orders.create({
        id: randomUUID(),
        tenantId,
        customerPhone: params.customerPhone,
        rawMessage: params.rawMessage,
        items: params.items,
        currency: params.currency,
        totalMinor,
        status: 'DRAFT',
      }),
    );
    await this.notifications.notifyOwner(
      tenantId,
      'WHATSAPP_ORDER',
      `Nouvelle commande via lien de ${params.customerPhone} : ${(totalMinor / 100).toFixed(2)} ${params.currency}. À confirmer.`,
      order.id,
    );
    return order;
  }

  findAll(tenantId: string, status?: WhatsAppOrderStatus): Promise<WhatsAppOrderEntity[]> {
    return this.orders.find({
      where: status ? { tenantId, status } : { tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(tenantId: string, id: string): Promise<WhatsAppOrderEntity> {
    const order = await this.orders.findOne({ where: { id, tenantId } });
    if (!order) {
      throw new NotFoundException(`Commande WhatsApp introuvable: ${id}`);
    }
    return order;
  }

  /** Confirme un brouillon → crée une vente (décrément de stock via SalesService). */
  async confirm(tenantId: string, id: string): Promise<WhatsAppOrderEntity> {
    const order = await this.findOne(tenantId, id);
    if (order.status !== 'DRAFT') {
      throw new BadRequestException(`Commande non confirmable (statut ${order.status})`);
    }
    if (order.items.length === 0 || !order.items.every((i) => i.matched && i.productId)) {
      throw new BadRequestException(
        'Tous les articles doivent être rapprochés du catalogue avant confirmation',
      );
    }

    const sale = await this.sales.create(tenantId, {
      currency: order.currency,
      lines: order.items.map((i) => ({
        productId: i.productId as string,
        quantity: i.quantity,
        unitPriceMinor: i.unitPriceMinor,
      })),
    });

    order.status = 'CONFIRMED';
    order.saleId = sale.id;
    return this.orders.save(order);
  }

  async cancel(tenantId: string, id: string): Promise<WhatsAppOrderEntity> {
    const order = await this.findOne(tenantId, id);
    if (order.status === 'CONFIRMED') {
      throw new BadRequestException('Une commande confirmée ne peut pas être annulée');
    }
    order.status = 'CANCELLED';
    return this.orders.save(order);
  }

  /** Agent Convertisseur : relance les brouillons en attente. */
  async runConverter(tenantId: string): Promise<{ pending: number; remindersSent: number }> {
    const drafts = await this.orders.find({ where: { tenantId, status: 'DRAFT' } });
    let remindersSent = 0;
    for (const order of drafts) {
      await this.notifications.sendRaw(
        tenantId,
        order.customerPhone,
        'WHATSAPP_FOLLOWUP',
        `Bonjour, votre commande est presque prête. Souhaitez-vous la confirmer ? Total estimé : ${(order.totalMinor / 100).toFixed(2)} ${order.currency}.`,
        order.id,
      );
      remindersSent += 1;
    }
    return { pending: drafts.length, remindersSent };
  }
}
