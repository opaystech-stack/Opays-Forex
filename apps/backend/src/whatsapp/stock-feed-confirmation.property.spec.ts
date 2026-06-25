import { ConflictException, ForbiddenException } from '@nestjs/common';
import fc from 'fast-check';

import { AuthUser, Role } from '../common/auth/roles.enum';
import { ConfirmationLinkEntity } from '../rag/entities/confirmation-link.entity';
import {
  StockFeedDraftEntity,
  StockFeedDraftItem,
} from '../rag/entities/stock-feed-draft.entity';
import { StockFeedConfirmationService } from './stock-feed-confirmation.service';

/**
 * Property 15 — Usage unique du Lien_Confirmation (task 10.5).
 *
 * Feature: intelligent-stock-rag-ocr, Property 15: Pour tout Lien_Confirmation et toute séquence de
 * tentatives de confirmation, le PREMIER appel par un Commercant autorisé crée les Mouvement_Stock_IN
 * du Brouillon_Alimentation associé (un seul brouillon, tenant et store), et toute confirmation
 * ultérieure est refusée sans créer de Mouvement_Stock_IN en double.
 *
 * Validates: Requirements 14.3, 14.4, 14.5
 */

const TENANT = 'tenant-1';
const STORE = 'store-1';
const AUTHORIZED_ROLES = [Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER];
const UNAUTHORIZED_ROLES = [Role.CAISSIER, Role.COMMERCIAL, Role.COMPTABLE];

type AttemptKind = 'authorized' | 'unauthorizedRole' | 'foreignTenant';

function actorFor(kind: AttemptKind, idx: number): AuthUser {
  switch (kind) {
    case 'authorized':
      return {
        sub: `u-${idx}`,
        tenantId: TENANT,
        role: AUTHORIZED_ROLES[idx % AUTHORIZED_ROLES.length],
        phone: '+243000',
      };
    case 'unauthorizedRole':
      return {
        sub: `u-${idx}`,
        tenantId: TENANT,
        role: UNAUTHORIZED_ROLES[idx % UNAUTHORIZED_ROLES.length],
        phone: '+243000',
      };
    case 'foreignTenant':
      return {
        sub: `u-${idx}`,
        tenantId: 'tenant-OTHER',
        role: Role.PROPRIETAIRE,
        phone: '+243000',
      };
  }
}

describe('StockFeedConfirmationService — usage unique (Property 15)', () => {
  it('Property 15: la première confirmation autorisée crée les mouvements ; toute confirmation ultérieure est refusée sans doublon', async () => {
    const itemArb: fc.Arbitrary<StockFeedDraftItem> = fc.record({
      label: fc.string({ minLength: 1, maxLength: 20 }),
      quantity: fc.integer({ min: 1, max: 50 }),
      unitCostMinor: fc.integer({ min: 0, max: 1_000_000 }),
      currency: fc.constant('USD' as const),
      productId: fc.uuid(),
    });

    const attemptArb = fc.constantFrom<AttemptKind>(
      'authorized',
      'unauthorizedRole',
      'foreignTenant',
    );

    await fc.assert(
      fc.asyncProperty(
        fc.array(itemArb, { minLength: 1, maxLength: 6 }),
        fc.array(attemptArb, { minLength: 1, maxLength: 30 }),
        async (items, attempts) => {
          const token = 'opaque-token';
          const draft: StockFeedDraftEntity = {
            id: 'draft-1',
            tenantId: TENANT,
            storeId: STORE,
            source: 'WHATSAPP',
            items,
            createdAt: new Date(),
          };
          const link: ConfirmationLinkEntity = {
            token,
            draftId: draft.id,
            tenantId: TENANT,
            storeId: STORE,
            usedAt: null,
            createdAt: new Date(),
          };

          const draftsRepo = {
            findOne: jest.fn(async ({ where }: any) =>
              where.id === draft.id ? draft : null,
            ),
          };
          const linksRepo = {
            findOne: jest.fn(async ({ where }: any) =>
              where.token === token ? link : null,
            ),
          };

          // StockService factice : compte les Mouvement_Stock_IN créés.
          const movements: any[] = [];
          const stock = {
            recordMovement: jest.fn(async (tenantId: string, dto: any) => {
              movements.push({ tenantId, ...dto });
              return {};
            }),
          };

          const audit = { append: jest.fn(async () => undefined) };
          const ai = {};
          const whatsapp = { send: jest.fn(async () => ({})) };

          // DataSource factice : la transaction sérialise lecture+écriture de `usedAt` sur le
          // MÊME objet `link` (compare-and-set atomique en mono-thread).
          const manager = {
            findOne: jest.fn(async (_entity: any, { where }: any) =>
              where.token === token ? link : null,
            ),
            save: jest.fn(async (entity: any) => entity),
          };
          const dataSource = {
            transaction: async (cb: any) => cb(manager),
          };

          const service = new StockFeedConfirmationService(
            draftsRepo as any,
            linksRepo as any,
            ai as any,
            stock as any,
            audit as any,
            whatsapp as any,
            dataSource as any,
          );

          let consumed = false;
          let expectedMovements = 0;

          for (let i = 0; i < attempts.length; i++) {
            const kind = attempts[i];
            const actor = actorFor(kind, i);
            const eligible = kind === 'authorized';

            if (!eligible) {
              // Non autorisé (rôle ou Tenant) ⇒ refus, AUCUNE consommation du lien (R14.4).
              await expect(service.confirm(token, actor)).rejects.toBeInstanceOf(
                ForbiddenException,
              );
              continue;
            }

            if (!consumed) {
              // Première confirmation autorisée ⇒ crée les Mouvement_Stock_IN (R14.4).
              const result = await service.confirm(token, actor);
              expect(result.movements).toHaveLength(items.length);
              for (const m of result.movements) {
                expect(typeof m.unitCostMinor).toBe('number');
                expect(Number.isInteger(m.unitCostMinor)).toBe(true);
              }
              consumed = true;
              expectedMovements = items.length;
            } else {
              // Usage unique (R14.5) ⇒ refus, aucun doublon.
              await expect(service.confirm(token, actor)).rejects.toBeInstanceOf(
                ConflictException,
              );
            }
          }

          // Invariant central : exactement `items.length` mouvements si confirmé une fois, 0 sinon.
          expect(stock.recordMovement).toHaveBeenCalledTimes(expectedMovements);
          // Tous les mouvements portent le tenant + store du brouillon (cloisonnement).
          for (const m of movements) {
            expect(m.tenantId).toBe(TENANT);
            expect(m.storeId).toBe(STORE);
            expect(m.type).toBe('IN');
          }
          // Le verrou d'usage unique est posé au plus une fois.
          if (consumed) {
            expect(link.usedAt).not.toBeNull();
          } else {
            expect(link.usedAt).toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
