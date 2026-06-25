import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';

import { AuthUser } from '../common/auth/roles.enum';
import { StoreEntity } from '../stores/store.entity';
import { ActiveStoreSelectionEntity } from './entities/active-store-selection.entity';

/**
 * Résultat d'une sélection de Boutique_Active acceptée (R6.2).
 */
export interface ActiveStoreSelectionResult {
  /** Nouvel `active_store_id` persisté et appliqué aux Requete_IA ultérieures. */
  readonly activeStoreId: string;
  /** Tenant (== Boss_ID) propriétaire de la sélection. */
  readonly tenantId: string;
  /** Utilisateur propriétaire de la sélection. */
  readonly userId: string;
}

/**
 * Exception de sélection de Boutique_Active invalide ou non autorisée (R6.3).
 *
 * Levée lorsqu'une Boutique ciblée n'appartient pas au Tenant du Commercant OU n'existe pas.
 * Par cloisonnement, ces deux cas sont indiscernables côté client (aucune fuite d'existence
 * d'une Boutique d'un autre Tenant). La sélection précédente reste inchangée (fail-closed).
 */
export class InvalidStoreSelectionException extends ForbiddenException {
  constructor(
    public readonly requestedStoreId: string,
    public readonly previousActiveStoreId: string | null,
  ) {
    super({
      message:
        'Boutique invalide ou non autoris\u00e9e : impossible de la d\u00e9finir comme Boutique_Active.',
      requestedStoreId,
      previousActiveStoreId,
    });
  }
}

/**
 * `ActiveStoreService` — gestion de la Boutique_Active du Commercant (R6.1, R6.2, R6.3).
 *
 * Responsabilités :
 * - Lister les Boutiques du Tenant du Patron (`tenant_id == Boss_ID`) éligibles à la sélection (R6.1).
 * - Persister l'`active_store_id` sélectionné et l'appliquer à toutes les Requete_IA ultérieures.
 *   La persistance est synchrone (écriture immédiate du `ActiveStoreSelectionEntity`), donc le
 *   nouveau scope s'applique aux requêtes suivantes bien en deçà du plafond de 2 s (R6.2).
 * - Rejeter toute Boutique hors Tenant ou inexistante en conservant l'`active_store_id` précédent
 *   inchangé (fail-closed, R6.3). CRITIQUE — cloisonnement multi-boutique #1.
 *
 * Réutilisation imposée : la `StoreEntity` / le dépôt des Boutiques (livrés par
 * `mobile-merchant-suite`) sont consommés en lecture seule ; aucune logique de Boutique n'est
 * recréée ici. Le service est instanciable directement avec des dépôts en mémoire (unit/PBT).
 */
@Injectable()
export class ActiveStoreService {
  constructor(
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(ActiveStoreSelectionEntity)
    private readonly selections: Repository<ActiveStoreSelectionEntity>,
  ) {}

  /**
   * Liste les Boutiques du Tenant du Commercant (R6.1).
   *
   * Cloisonnement niveau 1 : seules les Boutiques dont `tenant_id == Boss_ID` (issu du JWT) sont
   * retournées ; aucune Boutique d'un autre Tenant n'est jamais exposée.
   */
  listStores(user: AuthUser): Promise<StoreEntity[]> {
    return this.stores.find({ where: { tenantId: user.tenantId } });
  }

  /**
   * Retourne l'`active_store_id` persisté du Commercant, ou `null` si aucune sélection n'existe.
   * C'est la valeur appliquée aux Requete_IA ultérieures.
   */
  async getActiveStoreId(user: AuthUser): Promise<string | null> {
    const row = await this.selections.findOne({
      where: { tenantId: user.tenantId, userId: user.sub },
    });
    return row?.activeStoreId ?? null;
  }

  /**
   * Sélectionne une Boutique_Active (R6.2, R6.3).
   *
   * - Si la Boutique appartient au Tenant du Commercant → persiste le nouvel `active_store_id` et
   *   le retourne ; il s'applique immédiatement aux Requete_IA ultérieures (R6.2).
   * - Si la Boutique n'appartient pas au Tenant OU n'existe pas → lève
   *   `InvalidStoreSelectionException`, en conservant l'`active_store_id` précédent inchangé
   *   (aucune écriture, fail-closed, R6.3).
   */
  async setActiveStore(
    user: AuthUser,
    storeId: string,
  ): Promise<ActiveStoreSelectionResult> {
    // Validation cloisonnée : la Boutique doit exister ET appartenir au Tenant du Commercant.
    // Le filtre `tenantId` exclut d'emblée toute Boutique d'un autre Tenant — une Boutique
    // étrangère et une Boutique inexistante donnent toutes deux `null` (aucune fuite, R6.3).
    const store = await this.stores.findOne({
      where: { id: storeId, tenantId: user.tenantId },
    });

    if (!store) {
      // Rejet : on ne touche PAS à la sélection persistée — l'`active_store_id` précédent
      // (le cas échéant) reste strictement inchangé (R6.3).
      const previous = await this.getActiveStoreId(user);
      throw new InvalidStoreSelectionException(storeId, previous);
    }

    // Acceptée : persistance synchrone de la nouvelle Boutique_Active (R6.2).
    const existing = await this.selections.findOne({
      where: { tenantId: user.tenantId, userId: user.sub },
    });
    const entity = existing
      ? Object.assign(existing, { activeStoreId: store.id })
      : this.selections.create({
          tenantId: user.tenantId,
          userId: user.sub,
          activeStoreId: store.id,
        });
    await this.selections.save(entity);

    return {
      activeStoreId: store.id,
      tenantId: user.tenantId,
      userId: user.sub,
    };
  }

  /**
   * Crée une Boutique de test rattachée à un Tenant. Utilitaire interne réservé aux tests et au
   * câblage ; conserve la génération d'`id` cohérente avec `StoresService`.
   */
  static buildStore(tenantId: string, name = 'Boutique'): StoreEntity {
    const store = new StoreEntity();
    store.id = randomUUID();
    store.tenantId = tenantId;
    store.name = name;
    store.location = null;
    store.createdAt = new Date();
    store.updatedAt = new Date();
    return store;
  }
}
