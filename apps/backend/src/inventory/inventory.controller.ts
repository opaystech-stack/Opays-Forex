import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Public } from '../common/auth/decorators';
import { OipApiKeyGuard } from '../oip/oip-api-key.guard';
import { GeoService, DEFAULT_RADIUS_KM } from '../geo/geo.service';

/**
 * Recherche d'inventaire géolocalisée — **route service-to-service** (Option C).
 *
 * Sécurité (ADR-012 §5) : `@Public()` contourne `JwtAuthGuard` (OIP = acteur
 * SYSTÈME, non un JWT utilisateur), puis `OipApiKeyGuard` impose la clé
 * `OIP_API_KEY` via l'en-tête `x-oip-api-key`. Réservé à la Gateway centrale
 * Opays HQ. Aucune donnée sensible client n'est exposée (cf. GeoService).
 *
 * Géolocalisation (Option A) : calcul Haversine **en JS pur** (geo.service.ts),
 * portable SQLite + PostgreSQL — aucune fonction SQL spécifique au SGBD.
 */
@Controller('api/inventory')
export class InventoryController {
  constructor(private readonly geo: GeoService) {}

  @Post('search-nearby')
  @Public()
  @UseGuards(OipApiKeyGuard)
  async searchNearbyPost(
    @Body()
    body: { lat: number; lng: number; radius?: number; query: string },
  ) {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new BadRequestException('lat/lng requis et numériques.');
    }
    const radius = Number.isFinite(Number(body.radius))
      ? Number(body.radius)
      : DEFAULT_RADIUS_KM;
    if (!body.query || !body.query.trim()) {
      throw new BadRequestException('query (produit) requise.');
    }
    const results = await this.geo.searchNearby({
      lat,
      lng,
      radius,
      query: body.query,
    });
    return {
      success: true,
      intent: 'inventory.search_nearby',
      center: { lat, lng, radiusKm: radius },
      count: results.length,
      results,
    };
  }

  /**
   * Variante GET (demandée par le cahier des charges Super App) — mêmes
   * contrôles de sécurité (service-to-service, `x-oip-api-key`).
   */
  @Get('search-nearby')
  @Public()
  @UseGuards(OipApiKeyGuard)
  async searchNearbyGet(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('query') query: string,
    @Query('radius') radius?: string,
  ) {
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      throw new BadRequestException('lat et lng doivent être des nombres décimaux (WGS84)');
    }
    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
      throw new BadRequestException('lat/lng hors plage WGS84 valide');
    }
    if (!query || !query.trim()) {
      throw new BadRequestException('query (terme produit) requis');
    }
    const radiusNum = radius ? Number(radius) : DEFAULT_RADIUS_KM;
    if (radius && (!Number.isFinite(radiusNum) || radiusNum <= 0)) {
      throw new BadRequestException('radius doit être un nombre positif (km)');
    }
    const results = await this.geo.searchNearby({
      lat: latNum,
      lng: lngNum,
      radius: radiusNum,
      query: query.trim(),
    });
    return {
      success: true,
      intent: 'inventory.search_nearby',
      center: { lat: latNum, lng: lngNum, radiusKm: radiusNum },
      count: results.length,
      results,
    };
  }
}
