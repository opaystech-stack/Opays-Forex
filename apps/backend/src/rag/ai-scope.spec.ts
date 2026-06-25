import { ForbiddenException } from '@nestjs/common';
import fc from 'fast-check';
import { AuthUser, Role } from '../common/auth/roles.enum';
import {
  AiScope,
  AiScopeAuditSink,
  ScopeAuditEvent,
  StoreRef,
  filterByScope,
  queryStoreIds,
} from './ai-scope';
import { AiScopeResolver } from './ai-scope.resolver';

// ---------------------------------------------------------------------------
// Outillage de test
// ---------------------------------------------------------------------------

/** Enregistreur d'audit en mémoire (port `AiScopeAuditSink`). */
class RecordingSink implements AiScopeAuditSink {
  readonly events: ScopeAuditEvent[] = [];
  append(event: ScopeAuditEvent): void {
    this.events.push(event);
  }
}

const TENANT = 'tenant-A';
const FOREIGN = 'tenant-B';

const ALL_ROLES = Object.values(Role);

function user(role: Role, tenantId = TENANT): AuthUser {
  return { sub: 'user-1', tenantId, role, phone: '+243000000000' };
}

/** Construit `count` identifiants de Boutique déterministes et uniques pour un préfixe. */
function storeIds(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}-s${i}`);
}

function storeRefs(ids: string[], tenantId: string): StoreRef[] {
  return ids.map((id) => ({ id, tenantId }));
}

// ===========================================================================
// 3.1 — Tests unitaires (exemples + cas limites)
// ===========================================================================

describe('AiScopeResolver — exemples', () => {
  it('Vendeur : restreint à son unique Boutique de rattachement', () => {
    const resolver = new AiScopeResolver();
    const stores = storeRefs(['s0', 's1', 's2'], TENANT);

    const scope = resolver.resolve(
      user(Role.CAISSIER),
      {},
      { stores, attachedStoreIds: ['s1'] },
    );

    expect(scope.tenantId).toBe(TENANT);
    expect(scope.allowedStoreIds).toEqual(['s1']);
    expect(scope.activeStoreId).toBe('s1');
    expect(scope.consolidated).toBe(false);
    expect(queryStoreIds(scope)).toEqual(['s1']);
  });

  it('Patron : accès transversal à toutes les Boutiques du Tenant, Active = sélection', () => {
    const resolver = new AiScopeResolver();
    const stores = storeRefs(['s0', 's1', 's2'], TENANT);

    const scope = resolver.resolve(
      user(Role.PROPRIETAIRE),
      { requestedStoreId: 's2' },
      { stores },
    );

    expect(scope.allowedStoreIds).toEqual(['s0', 's1', 's2']);
    expect(scope.activeStoreId).toBe('s2');
    expect(scope.consolidated).toBe(false);
    expect(queryStoreIds(scope)).toEqual(['s2']);
  });

  it('Patron consolidé : périmètre = toutes les Boutiques du Tenant', () => {
    const resolver = new AiScopeResolver();
    const stores = [
      ...storeRefs(['s0', 's1'], TENANT),
      ...storeRefs(['x0'], FOREIGN),
    ];

    const scope = resolver.resolve(
      user(Role.PROPRIETAIRE),
      { consolidated: true },
      { stores },
    );

    expect(scope.consolidated).toBe(true);
    expect(new Set(queryStoreIds(scope))).toEqual(new Set(['s0', 's1']));
    expect(queryStoreIds(scope)).not.toContain('x0');
  });

  it('Cible cross-tenant : ForbiddenException + entrée d\'audit', () => {
    const sink = new RecordingSink();
    const resolver = new AiScopeResolver(sink);
    const stores = storeRefs(['s0'], TENANT);

    expect(() =>
      resolver.resolve(
        user(Role.PROPRIETAIRE),
        { targetTenantId: FOREIGN },
        { stores },
      ),
    ).toThrow(ForbiddenException);
    expect(sink.events).toHaveLength(1);
    expect(sink.events[0].action).toBe('CROSS_TENANT_DENIED');
  });

  it('store_id non rattaché : ForbiddenException + audit', () => {
    const sink = new RecordingSink();
    const resolver = new AiScopeResolver(sink);
    const stores = [
      ...storeRefs(['s0'], TENANT),
      ...storeRefs(['x0'], FOREIGN),
    ];

    expect(() =>
      resolver.resolve(
        user(Role.MAGASINIER),
        { requestedStoreId: 'x0' },
        { stores, attachedStoreIds: ['s0'] },
      ),
    ).toThrow(ForbiddenException);
    expect(sink.events[0].action).toBe('CROSS_TENANT_DENIED');
  });

  it('Requête consolidée par un non-Patron : refusée + audit', () => {
    const sink = new RecordingSink();
    const resolver = new AiScopeResolver(sink);
    const stores = storeRefs(['s0', 's1'], TENANT);

    expect(() =>
      resolver.resolve(
        user(Role.GESTIONNAIRE),
        { consolidated: true },
        { stores, attachedStoreIds: ['s0'] },
      ),
    ).toThrow(ForbiddenException);
    expect(sink.events).toHaveLength(1);
  });

  it('Aucune Boutique_Active déterminable : fail-closed', () => {
    const resolver = new AiScopeResolver();
    const stores = storeRefs(['s0', 's1', 's2'], TENANT);

    // Patron, plusieurs boutiques, ni sélection ni consolidé → impossible de trancher.
    expect(() =>
      resolver.resolve(user(Role.PROPRIETAIRE), {}, { stores }),
    ).toThrow(ForbiddenException);
  });
});

// ===========================================================================
// 3.2 — Property 4 : Récupération RAG strictement cloisonnée
// ===========================================================================

describe('Property 4 — récupération RAG strictement cloisonnée', () => {
  // Feature: intelligent-stock-rag-ocr, Property 4: pour tout Magasin_Vectoriel et tout jeu de
  // données mêlant plusieurs tenants/boutiques, et pour tout AiScope, l'ensemble récupéré ne
  // contient que des éléments (tenant_id == Boss_ID) ET (store_id dans le périmètre autorisé) ;
  // ce sous-ensemble est exactement le contexte fourni au LLM.
  // Validates: Requirements 3.1, 3.3, 3.6, 5.1, 5.2, 15.2
  it('ne retient que les enregistrements du Tenant et du périmètre de Boutiques autorisé', () => {
    const idArb = fc.constantFrom('s0', 's1', 's2', 's3', 's4');
    const tenantArb = fc.constantFrom(TENANT, FOREIGN, 'tenant-C');

    const scopeArb: fc.Arbitrary<AiScope> = fc
      .record({
        tenantId: tenantArb,
        allowedStoreIds: fc.uniqueArray(idArb, { minLength: 1, maxLength: 5 }),
        consolidated: fc.boolean(),
      })
      .chain((s) =>
        fc
          .constantFrom(...s.allowedStoreIds)
          .map((activeStoreId) => ({
            tenantId: s.tenantId,
            role: Role.PROPRIETAIRE,
            activeStoreId,
            allowedStoreIds: s.allowedStoreIds,
            consolidated: s.consolidated,
          })),
      );

    const recordsArb = fc.array(
      fc.record({ tenantId: tenantArb, storeId: idArb }),
      { maxLength: 40 },
    );

    fc.assert(
      fc.property(scopeArb, recordsArb, (scope, records) => {
        const allowed = new Set(queryStoreIds(scope));
        const expected = records.filter(
          (r) => r.tenantId === scope.tenantId && allowed.has(r.storeId),
        );

        const result = filterByScope(scope, records);

        // Soundness : aucun enregistrement hors périmètre.
        for (const r of result) {
          expect(r.tenantId).toBe(scope.tenantId);
          expect(allowed.has(r.storeId)).toBe(true);
        }
        // Complétude : exactement le sous-ensemble attendu (contexte LLM = ce sous-ensemble).
        expect(result).toEqual(expected);
      }),
      { numRuns: 300 },
    );
  });
});

// ===========================================================================
// 3.3 — Property 5 : Rejet et audit des accès cross-tenant et cross-store
// ===========================================================================

describe('Property 5 — rejet et audit cross-tenant / cross-store', () => {
  // Feature: intelligent-stock-rag-ocr, Property 5: pour toute Requete_IA ciblant un tenant_id
  // différent du Tenant authentifié ou un store_id non rattaché au Commercant, le Backend refuse
  // la requête, ne retourne aucune donnée, et ajoute une entrée au Journal_Audit.
  // Validates: Requirements 5.3, 5.4, 5.5
  it('toute cible cross-tenant ou cross-store lève ForbiddenException et est journalisée', () => {
    const scenarioArb = fc.record({
      scenario: fc.constantFrom<'cross-tenant' | 'cross-store'>(
        'cross-tenant',
        'cross-store',
      ),
      role: fc.constantFrom(...ALL_ROLES),
      tStoreCount: fc.integer({ min: 0, max: 4 }),
      fStoreCount: fc.integer({ min: 1, max: 4 }),
      attachedCount: fc.integer({ min: 0, max: 4 }),
    });

    fc.assert(
      fc.property(scenarioArb, (cfg) => {
        const tStores = storeIds('T', cfg.tStoreCount);
        const fStores = storeIds('F', cfg.fStoreCount);
        const stores = [
          ...storeRefs(tStores, TENANT),
          ...storeRefs(fStores, FOREIGN),
        ];
        const attached = tStores.slice(0, cfg.attachedCount);

        const sink = new RecordingSink();
        const resolver = new AiScopeResolver(sink);

        const request =
          cfg.scenario === 'cross-tenant'
            ? { targetTenantId: FOREIGN }
            : { requestedStoreId: fStores[0] }; // Boutique d'un autre Tenant → jamais autorisée.

        let threw = false;
        let returned: AiScope | undefined;
        try {
          returned = resolver.resolve(user(cfg.role), request, {
            stores,
            attachedStoreIds: attached,
          });
        } catch (e) {
          threw = true;
          expect(e).toBeInstanceOf(ForbiddenException);
        }

        // Refus : aucune donnée (scope) retournée.
        expect(threw).toBe(true);
        expect(returned).toBeUndefined();
        // Journalisation de la tentative.
        expect(sink.events.length).toBeGreaterThanOrEqual(1);
        expect(sink.events[0].action).toBe('CROSS_TENANT_DENIED');
        expect(sink.events[0].tenantId).toBe(TENANT);
      }),
      { numRuns: 300 },
    );
  });
});

// ===========================================================================
// 3.4 — Property 6 : Requêtes consolidées limitées au Tenant du Patron
// ===========================================================================

describe('Property 6 — requêtes consolidées limitées au Tenant du Patron', () => {
  // Feature: intelligent-stock-rag-ocr, Property 6: une requête consolidée s'exécute sur
  // exactement les Boutiques dont tenant_id == Boss_ID du Patron (à l'exclusion de toute autre)
  // si et seulement si le Role est Proprietaire ; sinon elle est refusée sans retourner de donnée.
  // Validates: Requirements 6.4, 6.5, 6.6
  it('Patron → exactement les Boutiques du Tenant ; non-Patron → refus sans donnée', () => {
    const cfgArb = fc.record({
      role: fc.constantFrom(...ALL_ROLES),
      tStoreCount: fc.integer({ min: 1, max: 5 }),
      fStoreCount: fc.integer({ min: 0, max: 4 }),
      attachedCount: fc.integer({ min: 0, max: 5 }),
    });

    fc.assert(
      fc.property(cfgArb, (cfg) => {
        const tStores = storeIds('T', cfg.tStoreCount);
        const fStores = storeIds('F', cfg.fStoreCount);
        const stores = [
          ...storeRefs(tStores, TENANT),
          ...storeRefs(fStores, FOREIGN),
        ];

        const sink = new RecordingSink();
        const resolver = new AiScopeResolver(sink);

        if (cfg.role === Role.PROPRIETAIRE) {
          const scope = resolver.resolve(
            user(Role.PROPRIETAIRE),
            { consolidated: true },
            { stores },
          );
          expect(scope.consolidated).toBe(true);
          // Exactement les Boutiques du Tenant, aucune Boutique étrangère.
          expect(new Set(queryStoreIds(scope))).toEqual(new Set(tStores));
          for (const x of fStores) {
            expect(queryStoreIds(scope)).not.toContain(x);
          }
        } else {
          const attached = tStores.slice(0, cfg.attachedCount);
          let threw = false;
          let returned: AiScope | undefined;
          try {
            returned = resolver.resolve(
              user(cfg.role),
              { consolidated: true },
              { stores, attachedStoreIds: attached },
            );
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(ForbiddenException);
          }
          expect(threw).toBe(true);
          expect(returned).toBeUndefined();
          expect(sink.events.length).toBeGreaterThanOrEqual(1);
        }
      }),
      { numRuns: 300 },
    );
  });
});
