import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { AuthUser } from '../common/auth/roles.enum';
import {
  AiScope,
  AiScopeAuditSink,
  AiScopeContext,
  AiScopeRequest,
  isPatron,
  toAuditSnapshot,
} from './ai-scope';

/**
 * Résout le périmètre de Cloisonnement (`AiScope`) d'une Requete_IA à partir du JWT et de la
 * liste des Boutiques du Tenant (R5, R6).
 *
 * Conception **fail-closed** : toute ambiguïté ou toute cible hors périmètre se solde par un
 * `ForbiddenException` (et une entrée au Journal_Audit pour les tentatives cross-tenant /
 * cross-store), jamais par un accès élargi.
 *
 * Règles appliquées :
 * - `tenantId` est TOUJOURS celui du token (`AuthUser.tenantId`), jamais une entrée client (R5.1).
 * - Une cible `tenant_id` différente du Tenant authentifié est refusée et journalisée (R5.3).
 * - Un `store_id` non rattaché au Commercant est refusé et journalisé (R5.4, R5.5).
 * - Vendeur → restreint à sa/ses Boutique(s) de rattachement (R5.2).
 * - Patron (`PROPRIETAIRE`) → accès transversal à toutes les Boutiques du Tenant (R6.4).
 * - Requête consolidée → réservée au Patron ; refusée pour tout autre Role (R6.6).
 *
 * L'`AuditLogService` réel est injecté au câblage (tâche 6.8) via le port `AiScopeAuditSink` ;
 * le service reste instanciable directement (unit/PBT) sans dépendances.
 */
@Injectable()
export class AiScopeResolver {
  constructor(
    @Optional() private readonly audit?: AiScopeAuditSink,
  ) {}

  /**
   * Calcule l'`AiScope` immuable d'une requête. Lève `ForbiddenException` (fail-closed) pour toute
   * tentative cross-tenant, cross-store, ou consolidée sans le Role requis.
   */
  resolve(
    user: AuthUser,
    request: AiScopeRequest,
    context: AiScopeContext,
  ): AiScope {
    const tenantId = user.tenantId;
    const role = user.role;

    // R5.3 — cible cross-tenant explicite : refus + audit, aucune donnée retournée.
    if (
      request.targetTenantId != null &&
      request.targetTenantId !== tenantId
    ) {
      this.deny(
        user,
        request.targetTenantId,
        'tenant_id ciblé hors du Tenant authentifié',
      );
    }

    // Boutiques du Tenant uniquement (cloisonnement niveau 1 sur la liste source).
    const tenantStoreIds = context.stores
      .filter((s) => s.tenantId === tenantId)
      .map((s) => s.id);
    const tenantStoreSet = new Set(tenantStoreIds);

    // Boutiques accessibles selon le Role.
    let allowedStoreIds: string[];
    if (isPatron(role)) {
      // Patron : accès transversal à toutes les Boutiques du Tenant (R6.4).
      allowedStoreIds = [...tenantStoreIds];
    } else {
      // Vendeur / autres : strictement les Boutiques de rattachement appartenant au Tenant (R5.2).
      const attached = context.attachedStoreIds ?? [];
      allowedStoreIds = attached.filter((id) => tenantStoreSet.has(id));
    }
    const allowedSet = new Set(allowedStoreIds);

    // Requête consolidée — réservée au Patron (R6.6).
    const consolidatedRequested = request.consolidated === true;
    if (consolidatedRequested && !isPatron(role)) {
      this.deny(
        user,
        request.requestedStoreId ?? null,
        'requête consolidée demandée sans le Role Proprietaire',
        allowedStoreIds,
      );
    }
    const consolidated = consolidatedRequested && isPatron(role);

    // Détermination de la Boutique_Active.
    const requested = request.requestedStoreId ?? null;
    if (requested != null) {
      // Un store_id explicite doit appartenir au périmètre autorisé, sinon refus + audit (R5.4).
      if (!allowedSet.has(requested)) {
        this.deny(
          user,
          requested,
          'store_id non rattaché au Commercant',
          allowedStoreIds,
        );
      }
    }

    // Boutique_Active effective : la sélection, sinon l'unique Boutique autorisée.
    let activeStoreId: string | undefined = requested ?? undefined;
    if (activeStoreId == null) {
      if (consolidated && allowedStoreIds.length > 0) {
        // Consolidé sans sélection : la première Boutique sert de référence d'Active.
        activeStoreId = allowedStoreIds[0];
      } else if (allowedStoreIds.length === 1) {
        activeStoreId = allowedStoreIds[0];
      }
    }

    // Aucune Boutique_Active déterminable (rattachement absent / sélection requise) → fail-closed.
    if (activeStoreId == null) {
      throw new ForbiddenException(
        'Aucune Boutique_Active valide pour cette requête',
      );
    }

    return Object.freeze({
      tenantId,
      role,
      activeStoreId,
      allowedStoreIds: Object.freeze(allowedStoreIds),
      consolidated,
    });
  }

  /** Journalise une tentative refusée puis lève `ForbiddenException` (aucune donnée retournée). */
  private deny(
    user: AuthUser,
    targetId: string | null,
    reason: string,
    allowedStoreIds?: string[],
  ): never {
    const result = this.audit?.append({
      tenantId: user.tenantId,
      actorId: user.sub,
      action: 'CROSS_TENANT_DENIED',
      scope: toAuditSnapshot({
        tenantId: user.tenantId,
        role: user.role,
        allowedStoreIds,
      }),
      targetId,
    });
    // Audit best-effort : ne jamais masquer le refus si la journalisation échoue.
    if (result && typeof (result as Promise<void>).catch === 'function') {
      (result as Promise<void>).catch(() => undefined);
    }
    throw new ForbiddenException(`Accès refusé : ${reason}`);
  }
}
