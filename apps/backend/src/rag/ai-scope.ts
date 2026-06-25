import { Role } from '../common/auth/roles.enum';
import type {
  AuditAction,
  AuditScopeSnapshot,
} from './entities/audit-log.entity';

/**
 * Périmètre de Cloisonnement immuable d'une Requete_IA (R5, R6).
 *
 * Calculé par l'`AiScopeResolver` à partir du JWT (`AuthUser`) et de la liste des Boutiques du
 * Tenant. Toute opération RAG (vectorielle ou structurée) DOIT filtrer ses accès par ce scope
 * avant de toucher au Magasin_Vectoriel ou aux données structurées.
 *
 * Invariants garantis par construction (fail-closed) :
 * - `tenantId` provient TOUJOURS du token (jamais d'une entrée client) et vaut le Boss_ID.
 * - `allowedStoreIds` ne contient QUE des Boutiques dont `tenant_id == tenantId`.
 * - `activeStoreId` appartient TOUJOURS à `allowedStoreIds`.
 * - `consolidated` ne peut être vrai que pour le Role `PROPRIETAIRE`.
 */
export interface AiScope {
  /** Identifiant du Tenant (== Boss_ID), dérivé exclusivement du JWT. Cloisonnement niveau 1. */
  readonly tenantId: string;
  /** Role RBAC du Commercant authentifié. */
  readonly role: Role;
  /** Boutique_Active retenue pour la requête. Cloisonnement niveau 2. */
  readonly activeStoreId: string;
  /** Boutiques accessibles : Vendeur → sa boutique ; Patron → toutes les Boutiques du Tenant. */
  readonly allowedStoreIds: readonly string[];
  /** Requête consolidée multi-boutiques — réservée au Patron (`PROPRIETAIRE`). */
  readonly consolidated: boolean;
}

/**
 * Référence minimale de Boutique utilisée par le resolver (sous-ensemble de `StoreEntity`).
 * Volontairement découplé de TypeORM pour rester testable en logique pure.
 */
export interface StoreRef {
  readonly id: string;
  readonly tenantId: string;
}

/**
 * Contexte de résolution : toutes les Boutiques connues (tous tenants confondus, le resolver
 * filtre lui-même) et, pour un Vendeur, la ou les Boutiques auxquelles il est rattaché.
 */
export interface AiScopeContext {
  /** Boutiques connues, tous tenants confondus. Le resolver ne retient que celles du Tenant. */
  readonly stores: readonly StoreRef[];
  /** Pour un Vendeur : Boutiques de rattachement (employee.storeId). Ignoré pour le Patron. */
  readonly attachedStoreIds?: readonly string[];
}

/**
 * Paramètres de la Requete_IA pertinents pour le cloisonnement. Toutes les valeurs sont des
 * cibles *demandées* : le resolver les valide contre le périmètre réel et échoue en cas d'écart.
 */
export interface AiScopeRequest {
  /** Boutique_Active demandée/persistée. */
  readonly requestedStoreId?: string | null;
  /** `tenant_id` explicitement ciblé par la requête (le cas échéant). */
  readonly targetTenantId?: string | null;
  /** Demande de données consolidées multi-boutiques. */
  readonly consolidated?: boolean;
}

/** Tout enregistrement portant un double étiquetage de cloisonnement (chunk, ligne SQL, etc.). */
export interface ScopedRecord {
  readonly tenantId: string;
  readonly storeId: string;
}

/** Événement de refus à journaliser (port découplé de l'implémentation `AuditLogService`). */
export interface ScopeAuditEvent {
  readonly tenantId: string;
  readonly actorId: string;
  readonly action: AuditAction;
  readonly scope?: AuditScopeSnapshot | null;
  readonly targetId?: string | null;
}

/**
 * Port d'audit minimal. L'implémentation réelle (`AuditLogService`, tâche 3.13) est injectée au
 * câblage du module (tâche 6.8). En test, un enregistreur en mémoire suffit.
 */
export interface AiScopeAuditSink {
  append(event: ScopeAuditEvent): void | Promise<void>;
}

/** Le Patron (accès transversal à toutes les Boutiques du Tenant) est le Role `PROPRIETAIRE`. */
export function isPatron(role: Role): boolean {
  return role === Role.PROPRIETAIRE;
}

/**
 * Boutiques effectivement interrogées par une requête déjà cloisonnée :
 * - consolidée (Patron) → toutes les Boutiques autorisées du Tenant ;
 * - sinon → exactement la Boutique_Active.
 *
 * C'est l'ensemble exact passé en filtre au Magasin_Vectoriel / aux données structurées.
 */
export function queryStoreIds(scope: AiScope): string[] {
  return scope.consolidated
    ? [...scope.allowedStoreIds]
    : [scope.activeStoreId];
}

/**
 * Filtre de Cloisonnement canonique appliqué à toute récupération RAG (R3.3, R5.1, R5.2, R15.2).
 *
 * Ne conserve QUE les enregistrements dont `tenant_id == scope.tenantId` ET dont `store_id`
 * appartient au périmètre interrogé (`queryStoreIds`). Aucun enregistrement hors périmètre ne
 * peut traverser ce filtre — c'est l'invariant central du cloisonnement (Property 4).
 */
export function filterByScope<T extends ScopedRecord>(
  scope: AiScope,
  records: readonly T[],
): T[] {
  const allowed = new Set(queryStoreIds(scope));
  return records.filter(
    (r) => r.tenantId === scope.tenantId && allowed.has(r.storeId),
  );
}

/** Sérialise un `AiScope` pour le Journal_Audit (jamais de secret/token). */
export function toAuditSnapshot(
  partial: Pick<AiScope, 'tenantId' | 'role'> &
    Partial<Pick<AiScope, 'activeStoreId' | 'allowedStoreIds' | 'consolidated'>>,
): AuditScopeSnapshot {
  return {
    tenantId: partial.tenantId,
    role: partial.role,
    activeStoreId: partial.activeStoreId,
    allowedStoreIds: partial.allowedStoreIds
      ? [...partial.allowedStoreIds]
      : undefined,
    consolidated: partial.consolidated,
  };
}
