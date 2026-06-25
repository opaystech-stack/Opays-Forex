import fc from 'fast-check';

import { Role } from '../common/auth/roles.enum';
import { AiScope, AiScopeAuditSink, ScopeAuditEvent, queryStoreIds } from './ai-scope';
import {
  AiAnswer,
  DefaultResponseLeakGuard,
  LEAK_SUPPRESSED_MESSAGE,
  ScopedId,
} from './response-leak.guard';

/** Puits d'audit en mémoire : capture les événements `LEAK_SUPPRESSED` pour assertion. */
class RecordingAuditSink implements AiScopeAuditSink {
  readonly events: ScopeAuditEvent[] = [];
  append(event: ScopeAuditEvent): void {
    this.events.push(event);
  }
}

/** Réponse de base « sûre » utilisée comme entrée. */
function baseAnswer(text = 'Résumé métier en français.'): AiAnswer {
  return { answer: text, sources: ['chunk-1'], empty: false };
}

describe('DefaultResponseLeakGuard', () => {
  describe('enforce — exemples', () => {
    const scope: AiScope = {
      tenantId: 't-own',
      role: Role.PROPRIETAIRE,
      activeStoreId: 's-1',
      allowedStoreIds: ['s-1', 's-2'],
      consolidated: false,
    };

    it('laisse passer une réponse dont tous les identifiants sont dans le périmètre', () => {
      const sink = new RecordingAuditSink();
      const guard = new DefaultResponseLeakGuard(sink);
      const out = guard.enforce(scope, baseAnswer(), [
        { tenantId: 't-own', storeId: 's-1', id: 'c1' },
      ]);
      expect(out.suppressed).toBe(false);
      expect(out.answer).toBe('Résumé métier en français.');
      expect(sink.events).toHaveLength(0);
    });

    it('supprime et journalise lorsqu\u2019un identifiant appartient à un tenant étranger', () => {
      const sink = new RecordingAuditSink();
      const guard = new DefaultResponseLeakGuard(sink);
      const out = guard.enforce(scope, baseAnswer(), [
        { tenantId: 't-own', storeId: 's-1', id: 'c1' },
        { tenantId: 't-foreign', storeId: 'sx', id: 'c2' },
      ]);
      expect(out.suppressed).toBe(true);
      expect(out.answer).toBe(LEAK_SUPPRESSED_MESSAGE);
      expect(out.sources).toEqual([]);
      expect(out.empty).toBe(true);
      expect(sink.events).toHaveLength(1);
      expect(sink.events[0].action).toBe('LEAK_SUPPRESSED');
      expect(sink.events[0].tenantId).toBe('t-own');
    });

    it('supprime lorsqu\u2019un identifiant vise une Boutique hors périmètre (fail-closed)', () => {
      const sink = new RecordingAuditSink();
      const guard = new DefaultResponseLeakGuard(sink);
      const out = guard.enforce(scope, baseAnswer(), [
        { tenantId: 't-own', storeId: 's-9', id: 'c3' },
      ]);
      expect(out.suppressed).toBe(true);
      expect(sink.events).toHaveLength(1);
    });

    it('supprime sur identifiant non conforme (fail-closed) et fonctionne sans puits d\u2019audit', () => {
      const guard = new DefaultResponseLeakGuard();
      const out = guard.enforce(
        scope,
        baseAnswer(),
        [null as unknown as ScopedId],
      );
      expect(out.suppressed).toBe(true);
    });
  });

  /**
   * Feature: intelligent-stock-rag-ocr, Property 18: Suppression et audit des réponses à fuite
   * cross-tenant. Pour toute Reponse_IA, si elle référence des données rattachées à un tenant_id
   * autre que celui de la Requete_IA (ou à une Boutique hors périmètre), la garde supprime la
   * réponse (message FR neutre, aucune source, marquée supprimée) et journalise exactement un
   * incident LEAK_SUPPRESSED ; sinon la réponse est conservée et aucun incident n'est journalisé.
   *
   * Validates: Requirements 15.3
   */
  it('Property 18: réponse supprimée + auditée ssi un identifiant sort du périmètre', () => {
    const ownTenantArb = fc.uuid().map((u) => `t-${u}`);
    const storeArb = fc.uuid().map((u) => `s-${u}`);

    fc.assert(
      fc.property(
        ownTenantArb,
        fc.uniqueArray(storeArb, { minLength: 1, maxLength: 4 }),
        fc.boolean(),
        fc.array(fc.constantFrom('legit', 'foreignTenant', 'foreignStore'), {
          minLength: 0,
          maxLength: 8,
        }),
        (tenantId, stores, consolidated, kinds) => {
          const scope: AiScope = {
            tenantId,
            role: Role.PROPRIETAIRE,
            activeStoreId: stores[0],
            allowedStoreIds: stores,
            consolidated,
          };
          const queried = queryStoreIds(scope); // [active] ou toutes les boutiques si consolidé
          const queriedSet = new Set(queried);

          // Construit les identifiants récupérés selon le type tiré.
          const retrievedIds: ScopedId[] = kinds.map((kind, i): ScopedId => {
            switch (kind) {
              case 'foreignTenant':
                return { tenantId: `${tenantId}_FOREIGN`, storeId: queried[0], id: `c${i}` };
              case 'foreignStore':
                return { tenantId, storeId: `${stores[0]}_OUT_OF_SCOPE`, id: `c${i}` };
              case 'legit':
              default:
                return { tenantId, storeId: queried[i % queried.length], id: `c${i}` };
            }
          });

          // Oracle indépendant : fuite ssi un id n'est pas (tenant propre ET boutique interrogée).
          const expectLeak = retrievedIds.some(
            (id) => id.tenantId !== tenantId || !queriedSet.has(id.storeId as string),
          );

          const sink = new RecordingAuditSink();
          const guard = new DefaultResponseLeakGuard(sink);
          const out = guard.enforce(scope, baseAnswer(), retrievedIds);

          expect(out.suppressed).toBe(expectLeak);
          if (expectLeak) {
            expect(out.answer).toBe(LEAK_SUPPRESSED_MESSAGE);
            expect(out.sources).toEqual([]);
            expect(out.empty).toBe(true);
            expect(sink.events).toHaveLength(1);
            expect(sink.events[0].action).toBe('LEAK_SUPPRESSED');
            expect(sink.events[0].tenantId).toBe(tenantId);
          } else {
            expect(out.answer).toBe('Résumé métier en français.');
            expect(sink.events).toHaveLength(0);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
