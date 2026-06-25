import fc from 'fast-check';

import {
  PLAN_CODES,
  RAG_QUOTA_PRO_BYTES,
  getPlan,
  planIncludesFeature,
} from '../subscriptions/domain/plan';
import { RagUsageEntity } from './entities/rag-usage.entity';
import {
  RagQuotaExceededException,
  RagQuotaService,
  evaluateRagQuota,
} from './rag-quota.service';

/**
 * Fabrique un `RagQuotaService` dont le repository `RagUsageEntity` est mocké pour renvoyer
 * `usedBytes` (ou aucune ligne si `undefined`). Les tests instancient le service directement.
 */
function makeService(usedBytes?: number): RagQuotaService {
  const repo = {
    findOne: jest.fn(async () =>
      usedBytes === undefined ? null : ({ tenantId: 't1', usedBytes } as RagUsageEntity),
    ),
  };
  return new RagQuotaService(repo as any);
}

describe('RagQuotaService', () => {
  describe('assertQuota — exemples par plan', () => {
    it('Gratuit : refuse l\u2019import (RAG indisponible) avec message FR de mise \u00e0 niveau', async () => {
      const service = makeService(0);
      await expect(service.assertQuota('t1', 'FREE', 1024)).rejects.toBeInstanceOf(
        RagQuotaExceededException,
      );
      try {
        await service.assertQuota('t1', 'FREE', 1024);
        fail('aurait d\u00fb lever');
      } catch (e) {
        const ex = e as RagQuotaExceededException;
        expect(ex.decision.reason).toBe('PLAN_SANS_RAG');
        expect(ex.getResponse()).toMatchObject({ reason: 'PLAN_SANS_RAG' });
        expect((ex.getResponse() as any).message).toMatch(/plan sup\u00e9rieur/i);
      }
    });

    it('Pro : autorise tant que le volume cumul\u00e9 reste \u2264 50 Mo', async () => {
      const service = makeService(10 * 1024 * 1024);
      const decision = await service.assertQuota('t1', 'PRO', 5 * 1024 * 1024);
      expect(decision.allowed).toBe(true);
      expect(decision.quotaBytes).toBe(RAG_QUOTA_PRO_BYTES);
      expect(decision.remainingBytes).toBe(RAG_QUOTA_PRO_BYTES - 10 * 1024 * 1024);
    });

    it('Pro : accepte le cas exactement \u00e0 la fronti\u00e8re (volume cumul\u00e9 == 50 Mo)', async () => {
      const used = 40 * 1024 * 1024;
      const service = makeService(used);
      const decision = await service.assertQuota('t1', 'PRO', RAG_QUOTA_PRO_BYTES - used);
      expect(decision.allowed).toBe(true);
    });

    it('Pro : refuse strictement au-del\u00e0 de la fronti\u00e8re avec volume utilis\u00e9/restant coh\u00e9rents', async () => {
      const used = 40 * 1024 * 1024;
      const service = makeService(used);
      try {
        await service.assertQuota('t1', 'PRO', RAG_QUOTA_PRO_BYTES - used + 1);
        fail('aurait d\u00fb lever');
      } catch (e) {
        const ex = e as RagQuotaExceededException;
        expect(ex.decision.reason).toBe('QUOTA_DEPASSE');
        expect(ex.decision.usedBytes).toBe(used);
        expect(ex.decision.remainingBytes).toBe(RAG_QUOTA_PRO_BYTES - used);
      }
    });

    it('Enterprise : autorise sans limite de volume', async () => {
      const service = makeService(500 * 1024 * 1024);
      const decision = await service.assertQuota('t1', 'ENTERPRISE', 999 * 1024 * 1024);
      expect(decision.allowed).toBe(true);
      expect(decision.quotaBytes).toBeNull();
      expect(decision.remainingBytes).toBeNull();
    });

    it('renvoie 0 octet utilis\u00e9 lorsque le Tenant n\u2019a aucun enregistrement d\u2019usage', async () => {
      const service = makeService(undefined);
      await expect(service.getUsedBytes('t1')).resolves.toBe(0);
    });
  });

  /**
   * Feature: intelligent-stock-rag-ocr, Property 3: Application du Quota_RAG par plan d'abonnement.
   * Pour tout triplet (plan, volume cumulé utilisé, taille du fichier), l'import est autorisé si et
   * seulement si le plan inclut le RAG_Vectoriel et que le nouveau volume cumulé reste dans le
   * Quota_RAG (Gratuit indisponible ; Pro ≤ 50 Mo ; Enterprise illimité) ; en cas de refus, le
   * volume utilisé et le volume restant retournés sont cohérents avec l'état courant.
   *
   * Validates: Requirements 2.1, 2.2, 2.3, 2.4
   */
  it('Property 3: l\u2019import est autoris\u00e9 ssi plan RAG + volume cumul\u00e9 \u2264 quota, refus coh\u00e9rent', () => {
    // Générateur de tailles de fichier couvrant explicitement les cas de frontière Pro.
    const fileSizeArb = (used: number) =>
      fc.oneof(
        // Aléatoire (jusqu'à 2× le quota Pro).
        fc.nat({ max: 2 * RAG_QUOTA_PRO_BYTES }),
        // Exactement à la frontière du quota Pro (doit être accepté pour Pro).
        fc.constant(Math.max(0, RAG_QUOTA_PRO_BYTES - used)),
        // Un octet au-delà de la frontière (doit être refusé pour Pro).
        fc.constant(Math.max(0, RAG_QUOTA_PRO_BYTES - used) + 1),
      );

    fc.assert(
      fc.property(
        fc.constantFrom(...PLAN_CODES),
        fc.nat({ max: 2 * RAG_QUOTA_PRO_BYTES }),
        fc.nat({ max: 3 }),
        (planCode, usedBytes, fileMode) => {
          const plan = getPlan(planCode);
          // Choisit déterministiquement une taille de fichier via le mode (inclut les frontières).
          const candidates = [
            usedBytes % (RAG_QUOTA_PRO_BYTES + 1),
            Math.max(0, RAG_QUOTA_PRO_BYTES - usedBytes),
            Math.max(0, RAG_QUOTA_PRO_BYTES - usedBytes) + 1,
            0,
          ];
          const fileSize = candidates[fileMode];

          const decision = evaluateRagQuota(plan, usedBytes, fileSize);

          const ragAvailable = planIncludesFeature(plan, 'rag_vectoriel');
          const unlimited = plan.ragQuotaBytes === -1;

          // Oracle « si et seulement si ».
          let expectedAllowed: boolean;
          if (!ragAvailable) {
            expectedAllowed = false;
          } else if (unlimited) {
            expectedAllowed = true;
          } else {
            expectedAllowed = usedBytes + fileSize <= plan.ragQuotaBytes;
          }
          expect(decision.allowed).toBe(expectedAllowed);

          // Cohérence du volume utilisé retourné.
          expect(decision.usedBytes).toBe(usedBytes);
          expect(decision.fileSizeBytes).toBe(fileSize);

          if (unlimited) {
            expect(decision.quotaBytes).toBeNull();
            expect(decision.remainingBytes).toBeNull();
          } else {
            expect(decision.quotaBytes).toBe(plan.ragQuotaBytes);
            // Restant cohérent : plafond − utilisé, borné à ≥ 0.
            expect(decision.remainingBytes).toBe(Math.max(0, plan.ragQuotaBytes - usedBytes));
            expect(decision.remainingBytes! >= 0).toBe(true);
          }

          // En cas de refus, un motif est toujours fourni ; sinon aucun.
          if (decision.allowed) {
            expect(decision.reason).toBeNull();
          } else {
            expect(decision.reason).not.toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
