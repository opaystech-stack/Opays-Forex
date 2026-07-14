import { Controller, Get, UseGuards } from '@nestjs/common';
import { Public } from '../common/auth/decorators';
import { ManifestService } from './manifest.service';
import { OipApiKeyGuard } from './oip-api-key.guard';
import type { SemanticManifest } from './manifest.types';

/**
 * `OipController` — exposition du Semantic Manifest (ADR-012 §3).
 *
 * Route : `GET /api/oip/manifest` (le préfixe `api/oip` reproduit la convention
 * `/api/oip/manifest` de l'ADR-012, sans globalPrefix au niveau applicatif).
 *
 * Sécurité (ADR-012 §5) :
 *  - `@Public()` contourne `JwtAuthGuard` (OIP n'est pas un utilisateur JWT).
 *  - `OipApiKeyGuard` impose la clé `x-oip-api-key` (OIP_API_KEY).
 *  - Aucun `@Roles`/`@RequiresFeature` → RolesGuard/FeatureGuard laissent passer
 *    (comportement identique à un endpoint public authentifié par clé).
 */
@Controller('api/oip')
export class OipController {
  constructor(private readonly manifest: ManifestService) {}

  @Get('manifest')
  @Public()
  @UseGuards(OipApiKeyGuard)
  getManifest(): SemanticManifest {
    return this.manifest.buildManifest();
  }
}
