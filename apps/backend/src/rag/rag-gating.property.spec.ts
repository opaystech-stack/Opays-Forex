import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import fc from 'fast-check';

import { FEATURE_KEYS, FeatureKey } from '../subscriptions/domain/feature';
import {
  getPlan,
  isWithinQuota,
  PLAN_CODES,
  planIncludesFeature,
} from '../subscriptions/domain/plan';
import { FeatureGuard } from '../subscriptions/feature.guard';

/**
 * Property 10 — Gating serveur indépendant du frontend (task 6.9).
 *
 * Vérifie que le gating appliqué côté serveur (la garde `FeatureGuard` qui protège les endpoints
 * `rag`, exactement le mécanisme câblé par le `RagController` en 6.8) dépend UNIQUEMENT du plan
 * d'abonnement, jamais d'un quelconque indice « déverrouillé » fourni par l'App_Mobile :
 *  - une requête atteignant un endpoint gaté réussit si et seulement si le plan inclut la
 *    fonctionnalité, quel que soit le `unlockedHint` du client ;
 *  - sinon elle est refusée avec un statut de mise à niveau requise (403 `ForbiddenException`).
 *
 * Le même invariant est vérifié pour le quota de Boutiques (R8.1) via la règle pure
 * `isWithinQuota(used, plan.maxStores)` : la création d'une Boutique est autorisée ssi le plan le
 * permet, indépendamment du client.
 */

/** Construit un `ExecutionContext` minimal portant un `req.user` et un indice client falsifié. */
function makeContext(tenantId: string, unlockedHint: boolean): ExecutionContext {
  const request = {
    user: { sub: 'u1', tenantId, role: 'PROPRIETAIRE', phone: '+243000' },
    // Indice « déverrouillé » potentiellement falsifié par un client contournant l'UI.
    body: { unlocked: unlockedHint, featureUnlocked: unlockedHint },
    query: { unlocked: String(unlockedHint) },
  };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => function handler() {},
    getClass: () => class RagControllerStub {},
  } as unknown as ExecutionContext;
}

/** Reflector simulant `@RequiresFeature(feature)` posé sur la route. */
function reflectorFor(feature: FeatureKey): Reflector {
  return {
    getAllAndOverride: () => feature,
  } as unknown as Reflector;
}

/** SubscriptionsService simulant la résolution du plan courant (jamais suspendu ici). */
function subscriptionsFor(planCode: string) {
  return {
    resolve: async () => ({ plan: getPlan(planCode), suspended: false }),
  } as unknown as ConstructorParameters<typeof FeatureGuard>[1];
}

describe('RAG — gating serveur (Property 10)', () => {
  // Feature: intelligent-stock-rag-ocr, Property 10: Pour tout couple (plan d'Abonnement,
  // fonctionnalité), une requête atteignant un endpoint gaté réussit si et seulement si le plan
  // inclut la fonctionnalité, indépendamment de l'état d'affichage de l'App_Mobile ; sinon elle est
  // refusée avec un statut de mise à niveau requise.
  // Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 9.2
  it('Property 10: un endpoint gaté réussit ssi le plan inclut la fonctionnalité, quel que soit le frontend', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...PLAN_CODES),
        fc.constantFrom(...FEATURE_KEYS),
        fc.boolean(), // indice « déverrouillé » falsifiable côté client — ne doit RIEN changer
        async (planCode, feature, unlockedHint) => {
          const plan = getPlan(planCode);
          const expectedAllowed = planIncludesFeature(plan, feature);

          const guard = new FeatureGuard(
            reflectorFor(feature),
            subscriptionsFor(planCode),
          );
          const context = makeContext('tenant-1', unlockedHint);

          if (expectedAllowed) {
            // Plan incluant la fonctionnalité → accès autorisé côté serveur.
            await expect(guard.canActivate(context)).resolves.toBe(true);
          } else {
            // Hors plan → refus « mise à niveau requise », même si le client se prétend déverrouillé.
            let thrown: unknown;
            try {
              await guard.canActivate(context);
            } catch (error) {
              thrown = error;
            }
            expect(thrown).toBeInstanceOf(ForbiddenException);
          }

          // R8.1 — quota de Boutiques : autorisé ssi le plan le permet, indépendant du client.
          const used = unlockedHint ? plan.maxStores + 5 : 0;
          const storeAllowed = isWithinQuota(used, plan.maxStores);
          expect(storeAllowed).toBe(
            plan.maxStores === -1 ? true : used < plan.maxStores,
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});
