import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { ProductEntity } from '../products/product.entity';
import { WhatsAppFunnelService } from '../whatsapp/whatsapp-funnel.service';
import { CreateOrderLinkDto, PublicOrderDto } from './dto/order-link.dto';
import { OrderLinkEntity } from './order-link.entity';

export interface PublicLinkView {
  linkId: string;
  productName: string;
  unitPriceMinor: number;
  currency: string;
  businessName: string;
}

@Injectable()
export class OrderLinksService {
  constructor(
    @InjectRepository(OrderLinkEntity)
    private readonly links: Repository<OrderLinkEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
    private readonly funnel: WhatsAppFunnelService,
  ) {}

  private publicWebUrl(): string {
    return process.env.PUBLIC_WEB_URL ?? 'http://localhost:3001';
  }

  async create(tenantId: string, dto: CreateOrderLinkDto): Promise<{ linkId: string; url: string }> {
    const product = await this.products.findOne({ where: { id: dto.productId, tenantId } });
    if (!product) {
      throw new NotFoundException(`Produit introuvable: ${dto.productId}`);
    }
    const link = await this.links.save(
      this.links.create({
        id: randomUUID(),
        tenantId,
        productId: product.id,
        productName: product.name,
        unitPriceMinor: product.sellingPriceMinor,
        currency: product.currency,
        active: true,
      }),
    );
    return { linkId: link.id, url: `${this.publicWebUrl()}/order/${link.id}` };
  }

  listMine(tenantId: string): Promise<OrderLinkEntity[]> {
    return this.links.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  /** Vue publique (sans authentification) pour afficher le formulaire de commande. */
  async getPublic(linkId: string): Promise<PublicLinkView> {
    const link = await this.links.findOne({ where: { id: linkId, active: true } });
    if (!link) {
      throw new NotFoundException('Lien de commande introuvable ou inactif');
    }
    const tenant = await this.tenants.findOne({ where: { id: link.tenantId } });
    return {
      linkId: link.id,
      productName: link.productName,
      unitPriceMinor: link.unitPriceMinor,
      currency: link.currency,
      businessName: tenant?.name ?? 'OpaysBiz',
    };
  }

  /** Soumission publique d'une commande → brouillon chez le commerçant. */
  async submitOrder(linkId: string, dto: PublicOrderDto): Promise<{ orderId: string; status: string }> {
    const link = await this.links.findOne({ where: { id: linkId, active: true } });
    if (!link) {
      throw new NotFoundException('Lien de commande introuvable ou inactif');
    }
    const rawMessage = `Commande via lien — ${dto.customerName}${dto.address ? `, ${dto.address}` : ''} : ${dto.quantity} x ${link.productName}`;
    const order = await this.funnel.createDraftFromItems(link.tenantId, {
      customerPhone: dto.customerPhone,
      currency: link.currency,
      rawMessage,
      items: [
        {
          productId: link.productId,
          productName: link.productName,
          quantity: dto.quantity,
          unitPriceMinor: link.unitPriceMinor,
          matched: true,
        },
      ],
    });
    return { orderId: order.id, status: order.status };
  }
}
