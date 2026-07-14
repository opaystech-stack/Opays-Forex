import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Public } from '../common/auth/decorators';
import { ExecuteDto } from './execute.dto';
import { ExecutionService } from './execute.service';
import { ManifestService } from './manifest.service';
import { OipApiKeyGuard } from './oip-api-key.guard';
import type { SemanticManifest } from './manifest.types';

/**
 * `OipController` — branchement sémantique OIP (ADR-012 §3).
 *
 * Routes :
 *  - `GET  /api/oip/manifest`  : découverte du domaine (entities/operations/roles).
 *    Optionnellement filtré par profil sectoriel via `?actorId=<tenantId>`.
 *  - `POST /api/oip/execute`   : dispatcher universel `execute(entity, operation, payload)`
 *    piloté par OIP (Copilot IA / WhatsApp), routé vers les services NestJS existants.
 *
 * Sécurité (ADR-012 §5) : les deux routes sont `@Public()` (OIP = acteur SYSTÈME,
 * non un JWT utilisateur) + protégées par `OipApiKeyGuard` (`x-oip-api-key` == OIP_API_KEY).
 * Aucun `@Roles`/`@RequiresFeature` → RolesGuard/FeatureGuard laissent passer.
 */
@Controller('api/oip')
export class OipController {
  constructor(
    private readonly manifest: ManifestService,
    private readonly execution: ExecutionService,
  ) {}

  @Get('manifest')
  @Public()
  @UseGuards(OipApiKeyGuard)
  async getManifest(@Query('actorId') actorId?: string): Promise<SemanticManifest> {
    return this.manifest.buildManifestForActor(actorId);
  }

  @Post('execute')
  @Public()
  @UseGuards(OipApiKeyGuard)
  execute(@Body() dto: ExecuteDto) {
    return this.execution.execute(dto);
  }
}
