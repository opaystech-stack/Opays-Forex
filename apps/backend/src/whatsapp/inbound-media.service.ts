import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UploadedFileLike } from '../ai/ai-provider';
import { UserEntity } from '../auth/user.entity';
import { EmployeeEntity } from '../employees/employee.entity';
import { ActiveStoreSelectionEntity } from '../rag/entities/active-store-selection.entity';
import { StoreEntity } from '../stores/store.entity';
import {
  InboundMediaRef,
  WhatsAppMediaDownloader,
  WHATSAPP_MEDIA_DOWNLOADER,
} from './whatsapp-media.downloader';

/**
 * Identité résolue d'un expéditeur WhatsApp connu (R13.4).
 *
 * Cloisonnement : `tenantId` (== Boss_ID) ET `storeId` (Boutique_Active) accompagnent toute
 * opération issue de l'image entrante (brouillon, lien, mouvements).
 */
export interface ResolvedSender {
  readonly tenantId: string;
  /** Utilisateur/employé identifié — sert d'auteur dans le Journal_Audit. */
  readonly userId: string;
  /** Boutique_Active retenue pour le rattachement du Brouillon_Alimentation. */
  readonly storeId: string;
}

/**
 * `InboundMediaService` — identification de l'expéditeur et téléchargement du média (R13.2, R13.4).
 *
 * Identification du Tenant + Boutique_Active à partir du numéro expéditeur :
 *  1. par un `users` (téléphone unique) → Tenant + Boutique_Active persistée (sinon 1re Boutique) ;
 *  2. à défaut, par un `employees` actif (téléphone) → Tenant + sa Boutique d'affectation ;
 *  3. sinon → expéditeur inconnu (`null`), géré en amont par un évènement `WHATSAPP_IGNORED`.
 *
 * Réutilisations imposées : `UserEntity`/`EmployeeEntity`/`StoreEntity` (mobile-merchant-suite) et
 * `ActiveStoreSelectionEntity` (Boutique_Active) sont consommées en lecture seule ; aucune logique
 * de Boutique n'est recréée. Toutes les lectures sont des requêtes paramétrées TypeORM.
 */
@Injectable()
export class InboundMediaService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(EmployeeEntity)
    private readonly employees: Repository<EmployeeEntity>,
    @InjectRepository(StoreEntity)
    private readonly stores: Repository<StoreEntity>,
    @InjectRepository(ActiveStoreSelectionEntity)
    private readonly selections: Repository<ActiveStoreSelectionEntity>,
    @Inject(WHATSAPP_MEDIA_DOWNLOADER)
    private readonly downloader: WhatsAppMediaDownloader,
  ) {}

  /**
   * Identifie le Tenant et la Boutique_Active de l'expéditeur (R13.4). Renvoie `null` si le numéro
   * ne correspond à aucun Tenant connu (R13.5) ou si aucun rattachement de Boutique n'existe.
   */
  async identifySender(phone: string): Promise<ResolvedSender | null> {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      return null;
    }

    // 1. Utilisateur (téléphone unique) — Patron ou employé disposant d'un compte.
    const user = await this.users.findOne({ where: { phone: normalized } });
    if (user) {
      const storeId = await this.resolveUserStore(user.tenantId, user.id);
      if (!storeId) {
        return null;
      }
      return { tenantId: user.tenantId, userId: user.id, storeId };
    }

    // 2. Employé actif rattaché à une Boutique.
    const employee = await this.employees.findOne({
      where: { phone: normalized, active: true },
    });
    if (employee) {
      const storeId = employee.storeId ?? (await this.firstStoreId(employee.tenantId));
      if (!storeId) {
        return null;
      }
      return { tenantId: employee.tenantId, userId: employee.id, storeId };
    }

    // 3. Expéditeur inconnu.
    return null;
  }

  /** Télécharge l'image entrante via l'abstraction de téléchargement (R13.2). */
  downloadImage(ref: InboundMediaRef): Promise<UploadedFileLike> {
    return this.downloader.download(ref);
  }

  /**
   * Boutique_Active d'un utilisateur : sélection persistée si elle existe, sinon la première
   * Boutique du Tenant (repli déterministe). `null` si le Tenant n'a aucune Boutique.
   */
  private async resolveUserStore(
    tenantId: string,
    userId: string,
  ): Promise<string | null> {
    const selection = await this.selections.findOne({
      where: { tenantId, userId },
    });
    if (selection?.activeStoreId) {
      return selection.activeStoreId;
    }
    return this.firstStoreId(tenantId);
  }

  /** Première Boutique du Tenant (repli), ou `null` si aucune. */
  private async firstStoreId(tenantId: string): Promise<string | null> {
    const stores = await this.stores.find({ where: { tenantId } });
    if (stores.length === 0) {
      return null;
    }
    // Repli déterministe : ordre stable par identifiant.
    return [...stores].sort((a, b) => a.id.localeCompare(b.id))[0].id;
  }
}

/** Normalise un numéro de téléphone (trim ; conserve un éventuel `+` international). */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (typeof phone !== 'string') {
    return null;
  }
  const trimmed = phone.trim();
  return trimmed.length > 0 ? trimmed : null;
}
