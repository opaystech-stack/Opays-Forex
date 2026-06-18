import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Not, Repository } from 'typeorm';
import {
  CreateListingDto,
  PlaceOrderDto,
  UpdateOrderStatusDto,
} from './dto/marketplace.dto';
import { MarketplaceListingEntity } from './marketplace-listing.entity';
import { MarketplaceOrderEntity } from './marketplace-order.entity';

@Injectable()
export class MarketplaceService {
  constructor(
    @InjectRepository(MarketplaceListingEntity)
    private readonly listings: Repository<MarketplaceListingEntity>,
    @InjectRepository(MarketplaceOrderEntity)
    private readonly orders: Repository<MarketplaceOrderEntity>,
  ) {}

  // ---- Offres ----

  createListing(tenantId: string, dto: CreateListingDto): Promise<MarketplaceListingEntity> {
    return this.listings.save(
      this.listings.create({
        id: randomUUID(),
        sellerTenantId: tenantId,
        productName: dto.productName,
        description: dto.description ?? null,
        unitPriceMinor: dto.unitPriceMinor,
        currency: dto.currency ?? 'USD',
        minQuantity: dto.minQuantity ?? 1,
        active: true,
      }),
    );
  }

  /** Parcours des offres actives (espace partagé inter-tenant). */
  browse(tenantId: string, excludeOwn: boolean): Promise<MarketplaceListingEntity[]> {
    return this.listings.find({
      where: excludeOwn
        ? { active: true, sellerTenantId: Not(tenantId) }
        : { active: true },
      order: { createdAt: 'DESC' },
    });
  }

  myListings(tenantId: string): Promise<MarketplaceListingEntity[]> {
    return this.listings.find({
      where: { sellerTenantId: tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  // ---- Commandes ----

  async placeOrder(tenantId: string, dto: PlaceOrderDto): Promise<MarketplaceOrderEntity> {
    const listing = await this.listings.findOne({
      where: { id: dto.listingId, active: true },
    });
    if (!listing) {
      throw new NotFoundException(`Offre introuvable ou inactive: ${dto.listingId}`);
    }
    if (listing.sellerTenantId === tenantId) {
      throw new BadRequestException('Vous ne pouvez pas commander votre propre offre');
    }
    if (dto.quantity < listing.minQuantity) {
      throw new BadRequestException(
        `Quantité minimale: ${listing.minQuantity}`,
      );
    }
    const totalMinor = listing.unitPriceMinor * dto.quantity;
    return this.orders.save(
      this.orders.create({
        id: randomUUID(),
        buyerTenantId: tenantId,
        sellerTenantId: listing.sellerTenantId,
        listingId: listing.id,
        productName: listing.productName,
        quantity: dto.quantity,
        unitPriceMinor: listing.unitPriceMinor,
        totalMinor,
        currency: listing.currency,
        status: 'PLACED',
      }),
    );
  }

  myOrders(tenantId: string): Promise<MarketplaceOrderEntity[]> {
    return this.orders.find({
      where: { buyerTenantId: tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  receivedOrders(tenantId: string): Promise<MarketplaceOrderEntity[]> {
    return this.orders.find({
      where: { sellerTenantId: tenantId },
      order: { createdAt: 'DESC' },
    });
  }

  /** Seul le vendeur peut faire évoluer le statut d'une commande reçue. */
  async updateStatus(
    tenantId: string,
    orderId: string,
    dto: UpdateOrderStatusDto,
  ): Promise<MarketplaceOrderEntity> {
    const order = await this.orders.findOne({
      where: { id: orderId, sellerTenantId: tenantId },
    });
    if (!order) {
      throw new NotFoundException(`Commande introuvable: ${orderId}`);
    }
    if (order.status === 'CANCELLED' || order.status === 'SHIPPED') {
      throw new BadRequestException(`Commande non modifiable (statut ${order.status})`);
    }
    order.status = dto.status;
    return this.orders.save(order);
  }
}
