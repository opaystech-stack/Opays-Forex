import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { SemanticManifest, ManifestProfile } from './manifest.types';
import { MANIFEST_ENTITIES } from './entities/manifest.entities';
import { getSectorProfile, isEntityEnabled, SectorProfile } from './domain/sector-profiles';
import { TenantEntity, TenantSector } from '../auth/tenant.entity';

/**
 * Agrège les déclarations d'entités en un Semantic Manifest ADR-012.
 *
 * Source de vérité unique des entités : `entities/manifest.entities.ts`.
 * Le service reste une simple fabrique, mais il accepte un `sector` optionnel
 * pour injecter le profil actif et filtrer les entités masquées par métier.
 */
@Injectable()
export class ManifestService {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
  ) {}

  async buildManifestForActor(actorId?: string): Promise<SemanticManifest> {
    const sector = actorId ? await this.resolveSector(actorId) : undefined;
    return this.buildManifest(sector);
  }

  buildManifest(sector?: TenantSector): SemanticManifest {
    const profile = getSectorProfile(sector);
    const entities = sector
      ? this.filterEntitiesByProfile(MANIFEST_ENTITIES, profile)
      : { ...MANIFEST_ENTITIES };

    const activeProfile: ManifestProfile = {
      sector: profile.sector,
      displayName: profile.displayName,
      enabledEntities: profile.enabledEntities,
      hiddenEntities: profile.hiddenEntities,
      dictionary: profile.dictionary,
      extraFields: profile.extraFields,
      defaultFeatures: profile.defaultFeatures,
    };

    return {
      product: 'OpaysBiz',
      version: '1.0.0',
      activeProfile,
      entities,
    };
  }

  private async resolveSector(actorId: string): Promise<TenantSector | undefined> {
    const tenant = await this.tenants.findOne({ where: { id: actorId } });
    return tenant?.sector;
  }

  private filterEntitiesByProfile(
    entities: SemanticManifest['entities'],
    profile: SectorProfile,
  ): SemanticManifest['entities'] {
    const result: SemanticManifest['entities'] = {};
    for (const key of Object.keys(entities)) {
      if (isEntityEnabled(profile, key)) {
        result[key] = entities[key];
      }
    }
    return result;
  }
}
