import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuthUser } from '../common/auth/roles.enum';
import { EmployeeEntity } from '../employees/employee.entity';
import { ActiveStoreService } from './active-store.service';
import { AiScope, AiScopeContext, AiScopeRequest, StoreRef } from './ai-scope';
import { AiScopeResolver } from './ai-scope.resolver';

/**
 * Clé sous laquelle l'`AiScope` résolu est attaché à la requête HTTP.
 * Consommé par le décorateur de paramètre `@CurrentScope()`.
 */
export const AI_SCOPE_REQUEST_KEY = 'aiScope';

/**
 * `CloisonnementGuard` — garde transversale de Cloisonnement de la couche intelligence
 * (R5.1, R6, design §C « Garde de cloisonnement transversale »).
 *
 * Ordre d'exécution (CRITIQUE — cloisonnement #1) : appliquée au niveau du `RagController`, donc
 * elle s'exécute **après** les gardes globales `JwtAuthGuard` (peuple `req.user`), `RolesGuard`
 * (`@Roles`) et `FeatureGuard` (`@RequiresFeature`), et **avant** l'exécution de tout handler.
 * Aucun service RAG n'accède aux données sans `AiScope` : la garde calcule ce scope immuable et
 * l'attache à la requête (`req.aiScope`).
 *
 * Résolution **fail-closed** :
 *  - `tenantId` provient TOUJOURS du JWT (`AuthUser.tenantId`), jamais d'une entrée client.
 *  - La Boutique_Active retenue est la sélection persistée (`ActiveStoreService`) ou un `storeId`
 *    explicitement fourni — toujours validé contre le périmètre autorisé par l'`AiScopeResolver`.
 *  - Pour un Vendeur, les Boutiques de rattachement sont déduites des `employees` du Tenant.
 *  - Toute cible cross-tenant / cross-store, ou toute requête consolidée sans le Role Proprietaire,
 *    se solde par un refus (`ForbiddenException`) journalisé par le resolver — aucune donnée n'est
 *    accessible.
 *
 * Note : pour un envoi multipart (`POST /rag/documents`), le corps n'est pas encore analysé au
 * moment de la garde ; la Boutique_Active provient alors de la sélection persistée ou d'un
 * paramètre de requête `?storeId=`. Les requêtes JSON (`POST /rag/ask`) exposent `body.storeId`.
 */
@Injectable()
export class CloisonnementGuard implements CanActivate {
  constructor(
    private readonly resolver: AiScopeResolver,
    private readonly activeStore: ActiveStoreService,
    @InjectRepository(EmployeeEntity)
    private readonly employees: Repository<EmployeeEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user?.tenantId) {
      // JwtAuthGuard aurait dû peupler req.user ; fail-closed par sécurité.
      throw new ForbiddenException('Authentification requise pour cette fonctionnalité');
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const query = (request.query ?? {}) as Record<string, unknown>;

    // Boutique_Active demandée : storeId explicite (body/query) sinon sélection persistée.
    const explicitStoreId = pickString(body.storeId) ?? pickString(query.storeId);
    const persisted = await this.activeStore.getActiveStoreId(user);
    const requestedStoreId = explicitStoreId ?? persisted ?? null;

    // tenant_id éventuellement ciblé par le client : validé (et refusé si étranger) par le resolver.
    const targetTenantId =
      pickString(body.tenantId) ?? pickString(query.tenantId) ?? null;

    const consolidated =
      body.consolidated === true ||
      query.consolidated === 'true' ||
      query.consolidated === true;

    // Boutiques du Tenant (cloisonnement niveau 1) — jamais celles d'un autre Tenant.
    const stores: StoreRef[] = (await this.activeStore.listStores(user)).map((s) => ({
      id: s.id,
      tenantId: s.tenantId,
    }));

    // Pour un non-Patron, déduire les Boutiques de rattachement depuis les employés du Tenant.
    const attachedStoreIds = await this.resolveAttachedStoreIds(user);

    const scopeRequest: AiScopeRequest = {
      requestedStoreId,
      targetTenantId,
      consolidated,
    };
    const scopeContext: AiScopeContext = { stores, attachedStoreIds };

    // Lève ForbiddenException (+ audit) pour toute tentative cross-tenant/cross-store (R5.3, R5.4).
    const scope: AiScope = this.resolver.resolve(user, scopeRequest, scopeContext);

    request[AI_SCOPE_REQUEST_KEY] = scope;
    return true;
  }

  /**
   * Boutiques de rattachement d'un Commercant non-Patron, déduites de la table `employees` du
   * Tenant (rapprochement par numéro de téléphone, identité d'authentification). Retourne
   * `undefined` pour un Patron (accès transversal géré par le resolver).
   */
  private async resolveAttachedStoreIds(
    user: AuthUser,
  ): Promise<string[] | undefined> {
    if (!user.phone) {
      return [];
    }
    const rows = await this.employees.find({
      where: { tenantId: user.tenantId, phone: user.phone },
    });
    const ids = rows
      .map((e) => e.storeId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    return ids;
  }
}

/** Convertit une valeur de requête en chaîne non vide, sinon `undefined`. */
function pickString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Injecte l'`AiScope` cloisonné résolu par le `CloisonnementGuard`. Lève si la garde n'a pas
 * été exécutée (sécurité : aucun handler RAG ne doit s'exécuter sans scope).
 */
export const CurrentScope = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AiScope => {
    const request = ctx.switchToHttp().getRequest();
    const scope = request[AI_SCOPE_REQUEST_KEY] as AiScope | undefined;
    if (!scope) {
      throw new ForbiddenException('Périmètre de cloisonnement non résolu');
    }
    return scope;
  },
);
