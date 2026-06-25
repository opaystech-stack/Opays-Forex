import fc from 'fast-check';

import { AuthUser, Role } from '../common/auth/roles.enum';
import { StoreEntity } from '../stores/store.entity';
import {
  ActiveStoreService,
  InvalidStoreSelectionException,
} from './active-store.service';
import { ActiveStoreSelectionEntity } from './entities/active-store-selection.entity';

/**
 * Dépôt en mémoire minimal pour `StoreEntity` (lecture seule côté service). Couvre exactement le
 * sous-ensemble utilisé : `find({ where: { tenantId } })` et `findOne({ where: { id, tenantId } })`.
 */
function makeStoresRepo(stores: StoreEntity[]) {
  return {
    find: jest.fn(async ({ where }: any) =>
      stores.filter((s) => s.tenantId === where.tenantId),
    ),
    findOne: jest.fn(async ({ where }: any) =>
      stores.find((s) => s.id === where.id && s.tenantId === where.tenantId) ?? null,
    ),
  };
}

/**
 * Dépôt en mémoire pour `ActiveStoreSelectionEntity` — persiste réellement la sélection afin de
 * vérifier qu'elle s'applique aux lectures (Requete_IA) ultérieures.
 */
function makeSelectionsRepo() {
  const rows: ActiveStoreSelectionEntity[] = [];
  return {
    rows,
    findOne: jest.fn(async ({ where }: any) =>
      rows.find(
        (r) => r.tenantId === where.tenantId && r.userId === where.userId,
      ) ?? null,
    ),
    create: jest.fn((obj: Partial<ActiveStoreSelectionEntity>) =>
      Object.assign(new ActiveStoreSelectionEntity(), obj),
    ),
    save: jest.fn(async (entity: ActiveStoreSelectionEntity) => {
      const idx = rows.findIndex(
        (r) => r.tenantId === entity.tenantId && r.userId === entity.userId,
      );
      if (idx >= 0) {
        rows[idx] = entity;
      } else {
        rows.push(entity);
      }
      return entity;
    }),
  };
}

function makeService(stores: StoreEntity[]) {
  const storesRepo = makeStoresRepo(stores);
  const selectionsRepo = makeSelectionsRepo();
  const service = new ActiveStoreService(
    storesRepo as any,
    selectionsRepo as any,
  );
  return { service, storesRepo, selectionsRepo };
}

function user(tenantId: string, sub = 'u1', role: Role = Role.PROPRIETAIRE): AuthUser {
  return { sub, tenantId, role, phone: '+243000000000' };
}

describe('ActiveStoreService', () => {
  describe('listStores — R6.1', () => {
    it('ne liste que les Boutiques du Tenant du Patron (cloisonnement niveau 1)', async () => {
      const mine = [
        ActiveStoreService.buildStore('boss-1', 'A'),
        ActiveStoreService.buildStore('boss-1', 'B'),
      ];
      const foreign = [ActiveStoreService.buildStore('boss-2', 'X')];
      const { service } = makeService([...mine, ...foreign]);

      const result = await service.listStores(user('boss-1'));
      expect(result.map((s) => s.id).sort()).toEqual(mine.map((s) => s.id).sort());
    });
  });

  describe('setActiveStore — R6.2 / R6.3', () => {
    it('persiste une Boutique du Tenant et l\u2019applique aux requ\u00eates suivantes', async () => {
      const mine = [
        ActiveStoreService.buildStore('boss-1', 'A'),
        ActiveStoreService.buildStore('boss-1', 'B'),
      ];
      const { service } = makeService(mine);
      const u = user('boss-1');

      const res = await service.setActiveStore(u, mine[1].id);
      expect(res.activeStoreId).toBe(mine[1].id);
      // Appliqué : une lecture ultérieure renvoie la nouvelle Boutique_Active.
      await expect(service.getActiveStoreId(u)).resolves.toBe(mine[1].id);
    });

    it('rejette une Boutique d\u2019un autre Tenant et conserve la s\u00e9lection pr\u00e9c\u00e9dente', async () => {
      const mine = ActiveStoreService.buildStore('boss-1', 'A');
      const foreign = ActiveStoreService.buildStore('boss-2', 'X');
      const { service } = makeService([mine, foreign]);
      const u = user('boss-1');

      await service.setActiveStore(u, mine.id); // sélection initiale valide
      await expect(service.getActiveStoreId(u)).resolves.toBe(mine.id);

      await expect(service.setActiveStore(u, foreign.id)).rejects.toBeInstanceOf(
        InvalidStoreSelectionException,
      );
      // R6.3 — l'active_store_id précédent reste strictement inchangé.
      await expect(service.getActiveStoreId(u)).resolves.toBe(mine.id);
    });

    it('rejette une Boutique inexistante et conserve la s\u00e9lection pr\u00e9c\u00e9dente', async () => {
      const mine = ActiveStoreService.buildStore('boss-1', 'A');
      const { service } = makeService([mine]);
      const u = user('boss-1');
      await service.setActiveStore(u, mine.id);

      try {
        await service.setActiveStore(u, 'inexistant');
        fail('aurait d\u00fb lever');
      } catch (e) {
        const ex = e as InvalidStoreSelectionException;
        expect(ex.previousActiveStoreId).toBe(mine.id);
      }
      await expect(service.getActiveStoreId(u)).resolves.toBe(mine.id);
    });
  });

  /**
   * Feature: intelligent-stock-rag-ocr, Property 7: Persistance et validation de la Boutique_Active.
   * Pour toute séquence de sélections de Boutique_Active, si la boutique appartient au Tenant du
   * Patron alors le nouvel active_store_id est persistant et appliqué à toute Requete_IA ultérieure ;
   * si la boutique n'appartient pas au Tenant ou n'existe pas, la sélection est rejetée et
   * l'active_store_id précédent reste inchangé.
   *
   * Validates: Requirements 6.2, 6.3
   */
  it('Property 7: une s\u00e9lection valide persiste et s\u2019applique ; une s\u00e9lection invalide laisse l\u2019\u00e9tat inchang\u00e9', async () => {
    // Trois espèces de cibles de sélection.
    type Selection =
      | { kind: 'own' }
      | { kind: 'foreign' }
      | { kind: 'nonexistent' };

    const selectionArb: fc.Arbitrary<Selection> = fc.oneof(
      fc.constant({ kind: 'own' as const }),
      fc.constant({ kind: 'foreign' as const }),
      fc.constant({ kind: 'nonexistent' as const }),
    );

    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }), // nombre de boutiques du Tenant
        fc.integer({ min: 1, max: 3 }), // nombre de boutiques d'un autre Tenant
        fc.array(
          fc.record({
            selection: selectionArb,
            // index borné, replié sur le nombre réel de boutiques de l'espèce visée.
            index: fc.integer({ min: 0, max: 9 }),
          }),
          { minLength: 1, maxLength: 25 },
        ),
        async (ownCount, foreignCount, ops) => {
          const TENANT = 'boss-1';
          const FOREIGN = 'boss-2';
          const ownStores = Array.from({ length: ownCount }, (_, i) =>
            ActiveStoreService.buildStore(TENANT, `own-${i}`),
          );
          const foreignStores = Array.from({ length: foreignCount }, (_, i) =>
            ActiveStoreService.buildStore(FOREIGN, `foreign-${i}`),
          );
          const { service } = makeService([...ownStores, ...foreignStores]);
          const u = user(TENANT);

          // Oracle : l'active_store_id attendu, mis à jour seulement par les sélections valides.
          let expected: string | null = null;

          for (const op of ops) {
            let targetId: string;
            let shouldSucceed: boolean;
            if (op.selection.kind === 'own') {
              targetId = ownStores[op.index % ownStores.length].id;
              shouldSucceed = true;
            } else if (op.selection.kind === 'foreign') {
              targetId = foreignStores[op.index % foreignStores.length].id;
              shouldSucceed = false;
            } else {
              targetId = `ghost-${op.index}`;
              shouldSucceed = false;
            }

            if (shouldSucceed) {
              const res = await service.setActiveStore(u, targetId);
              expect(res.activeStoreId).toBe(targetId);
              expected = targetId;
            } else {
              let threw = false;
              try {
                await service.setActiveStore(u, targetId);
              } catch (e) {
                threw = true;
                expect(e).toBeInstanceOf(InvalidStoreSelectionException);
                // L'exception rapporte l'active_store_id précédent inchangé.
                expect((e as InvalidStoreSelectionException).previousActiveStoreId).toBe(
                  expected,
                );
              }
              expect(threw).toBe(true);
            }

            // Invariant après chaque opération : l'état persisté == l'oracle (applique aux requêtes
            // ultérieures), inchangé après une sélection invalide.
            await expect(service.getActiveStoreId(u)).resolves.toBe(expected);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
