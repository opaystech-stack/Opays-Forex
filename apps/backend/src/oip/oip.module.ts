import { Module } from '@nestjs/common';
import { OipController } from './oip.controller';
import { ManifestService } from './manifest.service';

/**
 * Module OIP — branchement sémantique ADR-012.
 *
 * Expose `GET /api/oip/manifest`. Aucune dépendance métier : le manifeste est déclaratif.
 * Le garde `OipApiKeyGuard` est appliqué au niveau du contrôleur (pas global) pour ne
 * protéger QUE la surface OIP.
 */
@Module({
  controllers: [OipController],
  providers: [ManifestService],
  exports: [ManifestService],
})
export class OipModule {}
