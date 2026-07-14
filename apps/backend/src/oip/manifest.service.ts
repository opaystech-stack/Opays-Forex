import { Injectable } from '@nestjs/common';
import type { SemanticManifest } from './manifest.types';
import { MANIFEST_ENTITIES } from './entities/manifest.entities';

/**
 * Agrège les déclarations d'entités en un Semantic Manifest ADR-012.
 *
 * Source de vérité unique du manifeste : `entities/manifest.entities.ts`.
 * Le service reste une simple fabrique (aucune dépendance DB) — le manifeste est
 * déclaratif et statique, conformément à ADR-012 §2.
 */
@Injectable()
export class ManifestService {
  buildManifest(): SemanticManifest {
    return {
      product: 'OpaysBiz',
      version: '1.0.0',
      entities: { ...MANIFEST_ENTITIES },
    };
  }
}
