import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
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
  getManifest(): SemanticManifest {
    return this.manifest.buildManifest();
  }

  @Post('execute')
  @Public()
  @UseGuards(OipApiKeyGuard)
  execute(@Body() dto: ExecuteDto) {
    return this.execution.execute(dto);
  }
}
