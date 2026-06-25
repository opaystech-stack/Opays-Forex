import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  AiScope,
  AiScopeAuditSink,
  queryStoreIds,
  toAuditSnapshot,
} from './ai-scope';

/**
 * ResponseLeakGuard — garde anti-fuite appliquée à toute Reponse_IA **avant** de la renvoyer au
 * Commercant (R15.3, design §C3, pipeline de recherche).
 *
 * Invariant de cloisonnement (utilisateurs #1 « cloisonnement strict » et #4 « zéro fuite ») :
 * une Reponse_IA ne doit JAMAIS exposer de données rattachées à un `tenant_id` étranger (ni à une
 * Boutique hors périmètre). La garde inspecte les enregistrements effectivement récupérés
 * (`retrievedIds`) qui ont alimenté la réponse ; si l'un d'eux sort du périmètre de la requête,
 * la réponse est **supprimée** (remplacée par un message FR neutre) et l'incident est journalisé
 * sous l'action `LEAK_SUPPRESSED`.
 *
 * Conception **fail-closed** : en cas de doute (scope invalide, identifiant mal formé, entrée non
 * conforme), la réponse est supprimée. Jamais de contenu hors périmètre ne traverse la garde.
 *
 * @Injectable : le puits d'audit réel (`AuditLogService`, tâche 3.13) est injecté au câblage
 * (tâche 6.4/6.8). Les tests instancient la garde directement avec un puits factice.
 */

/** Reponse_IA produite par le RAG (forme partagée par les services vectoriel et structuré). */
export interface AiAnswer {
  /** Texte de la réponse en français. */
  readonly answer: string;
  /** Références/sources citées (identifiants de chunks ou libellés). */
  readonly sources: readonly string[];
  /** Vrai si aucune information pertinente n'a été trouvée. */
  readonly empty: boolean;
  /** Vrai si la réponse a été supprimée par la garde anti-fuite. */
  readonly suppressed?: boolean;
}

/**
 * Identifiant d'un enregistrement récupéré ayant alimenté la réponse, avec son double étiquetage
 * de cloisonnement. `storeId`/`id` sont optionnels mais, fail-closed, un `tenantId` manquant ou
 * non conforme est traité comme hors périmètre.
 */
export interface ScopedId {
  readonly tenantId: string;
  readonly storeId?: string;
  readonly id?: string;
}

/**
 * Message FR neutre renvoyé lorsqu'une réponse est supprimée pour risque de fuite. Ne révèle
 * aucune donnée du tenant étranger.
 */
export const LEAK_SUPPRESSED_MESSAGE =
  "Cette réponse a été supprimée par mesure de sécurité : un risque d'accès à des données " +
  "n'appartenant pas à votre commerce a été détecté.";

export interface ResponseLeakGuard {
  enforce(
    scope: AiScope,
    answer: AiAnswer,
    retrievedIds: readonly ScopedId[],
  ): AiAnswer;
}

/**
 * Token DI pour le puits d'audit de la garde anti-fuite (implémenté par l'`AuditLogService` réel,
 * câblé lors de l'intégration ; factice en test). Réutilise le contrat `AiScopeAuditSink` défini
 * dans `ai-scope.ts`.
 */
export const RESPONSE_LEAK_AUDIT_SINK = Symbol('RESPONSE_LEAK_AUDIT_SINK');

@Injectable()
export class DefaultResponseLeakGuard implements ResponseLeakGuard {
  constructor(
    @Optional()
    @Inject(RESPONSE_LEAK_AUDIT_SINK)
    private readonly audit?: AiScopeAuditSink,
  ) {}

  /**
   * Inspecte les enregistrements récupérés au regard du périmètre `scope`. Supprime et journalise
   * la réponse si au moins un identifiant sort du périmètre (tenant étranger ou Boutique hors
   * périmètre), ou si l'entrée est non conforme (fail-closed).
   */
  enforce(
    scope: AiScope,
    answer: AiAnswer,
    retrievedIds: readonly ScopedId[],
  ): AiAnswer {
    if (!isValidScope(scope)) {
      // Pas de périmètre fiable → on ne peut rien garantir → suppression fail-closed.
      this.logLeak(scope, undefined);
      return suppress();
    }

    // Entrée non conforme (jamais un tableau) → fail-closed.
    const ids: readonly unknown[] = Array.isArray(retrievedIds) ? retrievedIds : [];

    const allowedStores = new Set(queryStoreIds(scope));
    const offending = ids.find((id) => !isWithinScope(id, scope.tenantId, allowedStores));

    if (offending !== undefined) {
      const foreignTenantId = extractTenantId(offending);
      this.logLeak(scope, foreignTenantId);
      return suppress();
    }

    // Aucun identifiant hors périmètre : la réponse est sûre, renvoyée telle quelle (normalisée).
    return normalizeAnswer(answer);
  }

  /**
   * Journalise l'incident de fuite (`LEAK_SUPPRESSED`) en best-effort : un échec d'audit ne doit
   * jamais empêcher la suppression de sécurité.
   */
  private logLeak(scope: AiScope | undefined, foreignTenantId: string | undefined): void {
    if (!this.audit) {
      return;
    }
    try {
      const tenantId = scope && typeof scope.tenantId === 'string' ? scope.tenantId : 'unknown';
      const result = this.audit.append({
        tenantId,
        actorId: 'system',
        action: 'LEAK_SUPPRESSED',
        scope: scope && isValidScope(scope) ? toAuditSnapshot(scope) : { tenantId },
        targetId: foreignTenantId ?? null,
      });
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => undefined);
      }
    } catch {
      /* l'audit ne doit jamais masquer la suppression de sécurité */
    }
  }
}

/** Vérifie qu'un périmètre est exploitable (tenant + boutiques cohérents). */
function isValidScope(scope: AiScope | undefined): scope is AiScope {
  return (
    !!scope &&
    typeof scope.tenantId === 'string' &&
    scope.tenantId.length > 0 &&
    typeof scope.activeStoreId === 'string' &&
    Array.isArray(scope.allowedStoreIds)
  );
}

/**
 * Un identifiant est dans le périmètre si et seulement si son `tenantId` est conforme et égal à
 * celui de la requête, ET (lorsqu'un `storeId` est fourni) qu'il appartient aux Boutiques
 * interrogées. Tout écart, ou toute forme non conforme, est hors périmètre (fail-closed).
 */
function isWithinScope(
  candidate: unknown,
  tenantId: string,
  allowedStores: ReadonlySet<string>,
): boolean {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const record = candidate as Record<string, unknown>;
  if (typeof record.tenantId !== 'string' || record.tenantId !== tenantId) {
    return false;
  }
  // storeId optionnel : s'il est présent, il doit appartenir au périmètre interrogé.
  if (record.storeId !== undefined && record.storeId !== null) {
    if (typeof record.storeId !== 'string' || !allowedStores.has(record.storeId)) {
      return false;
    }
  }
  return true;
}

/** Récupère un `tenantId` d'identifiant pour la cible d'audit (sans jamais lever). */
function extractTenantId(candidate: unknown): string | undefined {
  if (typeof candidate === 'object' && candidate !== null) {
    const value = (candidate as Record<string, unknown>).tenantId;
    if (typeof value === 'string') {
      return value;
    }
  }
  return undefined;
}

/** Réponse supprimée standard (message FR neutre, aucune source, marquée `suppressed`). */
function suppress(): AiAnswer {
  return {
    answer: LEAK_SUPPRESSED_MESSAGE,
    sources: [],
    empty: true,
    suppressed: true,
  };
}

/** Normalise une réponse sûre en garantissant un tableau de sources et `suppressed=false`. */
function normalizeAnswer(answer: AiAnswer): AiAnswer {
  return {
    answer: typeof answer?.answer === 'string' ? answer.answer : '',
    sources: Array.isArray(answer?.sources) ? [...answer.sources] : [],
    empty: Boolean(answer?.empty),
    suppressed: false,
  };
}
