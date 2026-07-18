import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { StoreEntity } from '../stores/store.entity';
import { StockMovementEntity } from '../stock/stock-movement.entity';
import {
  currentQuantity,
  InventoryMovement,
  MovementType,
} from '../stock/domain/valuation';

/** Rayon de recherche par défaut (km) si non fourni. */
export const DEFAULT_RADIUS_KM = 10;

/** Rayon maximal autorisé (km) pour éviter les requêtes de matching déraisonnables. */
export const MAX_RADIUS_KM = 100;

/** Constante terrestre pour la formule de Haversine. */
const EARTH_RADIUS_KM = 6371;

/** Convertit un degré en radian. */
function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Distance Haversine (km) entre deux points WGS84.
 * Pure, portable SQLite + PostgreSQL (calculée après requête SQL).
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface NearbyResult {
  store: {
    id: string;
    tenantId: string;
    name: string;
    location?: string | null;
    latitude: number;
    longitude: number;
    distanceKm: number;
  };
  product: {
    id: string;
    name: string;
    sku: string;
    sellingPriceMinor: number;
    currency: string;
  };
  availableQuantity: number;
}

interface SearchParams {
  lat: number;
  lng: number;
  radius: number;
  query: string;
}

@Injectable()
export class GeoService {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(StockMovementEntity)
    private readonly movements: Repository<StockMovementEntity>,
  ) {}

  /**
   * Recherche cross-tenant B2B2C : retourne les boutiques (tous tenants) ayant
   * le produit `query` en stock dans le rayon autour de (lat, lng), triées par
   * distance croissante.
   *
   * Sécurité : route service-to-service (OIP_API_KEY, Hub Central Opays HQ).
   * Aucune donnée sensible client n'est exposée — uniquement store + produit +
   * quantité disponible + distance.
   */
  async searchNearby(params: SearchParams): Promise<NearbyResult[]> {
    const radius = Math.min(Math.max(params.radius, 0.1), MAX_RADIUS_KM);
    const needle = params.query.trim().toLowerCase();
    if (!needle) {
      return [];
    }

    // 1. Produits matchant la requête (tous tenants).
    const matchedProducts = await this.products
      .createQueryBuilder('p')
      .where('LOWER(p.name) LIKE :q OR LOWER(p.sku) LIKE :q', {
        q: `%${needle}%`,
      })
      .getMany();
    if (matchedProducts.length === 0) {
      return [];
    }
    const productIds = matchedProducts.map((p) => p.id);
    const productById = new Map(matchedProducts.map((p) => [p.id, p]));

    // 2. Mouvements de stock (entrées/sorties) pour ces produits, affectés à une boutique.
    const rows = await this.movements.find({
      where: { productId: In(productIds), storeId: Not(IsNull()) },
      order: { seq: 'ASC' },
    });

    // 3. Quantité courante agrégée par (tenantId, productId, storeId).
    const qtyByStoreProduct = new Map<string, number>();
    for (const productId of productIds) {
      const rowsForProduct = rows.filter((r) => r.productId === productId);
      const byStore = new Map<string, InventoryMovement[]>();
      for (const r of rowsForProduct) {
        const key = `${r.tenantId}__${r.storeId}`;
        const list = byStore.get(key) ?? [];
        list.push({
          type: r.type as MovementType,
          quantity: r.quantity,
        });
        byStore.set(key, list);
      }
      for (const [key, mvts] of byStore) {
        const [tenantId, storeId] = key.split('__');
        const mapKey = `${tenantId}__${productId}__${storeId}`;
        qtyByStoreProduct.set(mapKey, (qtyByStoreProduct.get(mapKey) ?? 0) + currentQuantity(mvts));
      }
    }

    // 4. Boutiques géolocalisées, filtrées par rayon Haversine.
    const allStores = await this.stores.find({
      where: { latitude: Not(IsNull()), longitude: Not(IsNull()) },
    });

    const results: NearbyResult[] = [];
    for (const store of allStores) {
      const distanceKm = haversineKm(
        params.lat,
        params.lng,
        store.latitude as number,
        store.longitude as number,
      );
      if (distanceKm > radius) {
        continue;
      }

      // Produits en stock dans cette boutique.
      const inStock: Array<{ productId: string; qty: number }> = [];
      for (const productId of productIds) {
        const qty = qtyByStoreProduct.get(
          `${store.tenantId}__${productId}__${store.id}`,
        );
        if (qty && qty > 0) {
          inStock.push({ productId, qty });
        }
      }
      if (inStock.length === 0) {
        continue;
      }

      for (const { productId, qty } of inStock) {
        const product = productById.get(productId);
        if (!product) continue;
        results.push({
          store: {
            id: store.id,
            tenantId: store.tenantId,
            name: store.name,
            location: store.location ?? null,
            latitude: store.latitude as number,
            longitude: store.longitude as number,
            distanceKm: Math.round(distanceKm * 100) / 100,
          },
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku,
            sellingPriceMinor: product.sellingPriceMinor,
            currency: product.currency,
          },
          availableQuantity: qty,
        });
      }
    }

    // Tri par distance croissante (produit le plus proche d'abord).
    results.sort((a, b) => a.store.distanceKm - b.store.distanceKm);
    return results;
  }
}
