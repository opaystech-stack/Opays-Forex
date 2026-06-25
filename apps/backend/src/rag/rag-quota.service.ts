import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  PlanDefinition,
  getPlan,
  planIncludesFeature,
} from '../subscriptions/domain/plan';
import { RagUsageEntity } from './entities/rag-usage.entity';

/**
 * Quota_RAG — application du plafond documentaire du RAG_Vectoriel par plan d'abonnement (R2).
 *
 * Règles métier (cf. catalogue `plan.ts`, jamais redéfini ici) :
 * - Gratuit : RAG_Vectoriel indisponible (la fonctionnalité `rag_vectoriel` est absente du plan) →
 *   import refusé, invitation à passer à un plan supérieur (R2.1).
 * - Pro : import autorisé tant que le volume cumulé reste inférieur ou égal au Quota_RAG (50 Mo) (R2.2).
 * - Enterprise : import autorisé sans limite de volume (R2.3).
 * - En cas de refus, le volume utilisé et le volume restant retournés sont cohérents avec l'état
 *   courant (R2.4).
 *
 * Sémantique de frontière : un import dont le volume cumulé projeté est **inférieur ou égal** au
 * Quota_RAG est accepté ; strictement au-delà → refusé.
 */

/** Motif de refus d'un import RAG (null lorsqu'autorisé). */
export type RagQuotaRefusalReason = 'PLAN_SANS_RAG' | 'QUOTA_DEPASSE' | null;

/** Décision de quota — toujours cohérente, que l'import soit accepté ou refusé. */
export interface RagQuotaDecision {
  /** Vrai si l'import est autorisé. */
  allowed: boolean;
  /** Vrai si le plan inclut le RAG_Vectoriel. */
  ragAvailable: boolean;
  /** Volume cumulé déjà utilisé avant cet import, en octets (≥ 0). */
  usedBytes: number;
  /** Taille du fichier candidat, en octets (≥ 0). */
  fileSizeBytes: number;
  /** Plafond du plan en octets ; `null` = illimité. */
  quotaBytes: number | null;
  /** Volume restant avant cet import ; `null` = illimité. */
  remainingBytes: number | null;
  /** Motif de refus (null si autorisé). */
  reason: RagQuotaRefusalReason;
}

/**
 * Évalue le quota RAG pour un triplet (plan, volume utilisé, taille fichier). Logique pure et
 * déterministe, sans dépendance framework — testable directement par property-based testing.
 */
export function evaluateRagQuota(
  plan: PlanDefinition,
  usedBytes: number,
  fileSizeBytes: number,
): RagQuotaDecision {
  const used = Math.max(0, Math.trunc(usedBytes));
  const fileSize = Math.max(0, Math.trunc(fileSizeBytes));
  const ragAvailable = planIncludesFeature(plan, 'rag_vectoriel');
  const unlimited = plan.ragQuotaBytes === -1;

  // Quota exposé : null si illimité, sinon le plafond du plan (0 pour Gratuit).
  const quotaBytes = unlimited ? null : plan.ragQuotaBytes;
  // Restant avant cet import : null si illimité, sinon plafond − utilisé borné à ≥ 0.
  const remainingBytes = unlimited ? null : Math.max(0, plan.ragQuotaBytes - used);

  // Plan sans RAG_Vectoriel (Gratuit) → toujours refusé.
  if (!ragAvailable) {
    return {
      allowed: false,
      ragAvailable: false,
      usedBytes: used,
      fileSizeBytes: fileSize,
      quotaBytes,
      remainingBytes,
      reason: 'PLAN_SANS_RAG',
    };
  }

  // Plan illimité (Enterprise) → toujours autorisé.
  if (unlimited) {
    return {
      allowed: true,
      ragAvailable: true,
      usedBytes: used,
      fileSizeBytes: fileSize,
      quotaBytes: null,
      remainingBytes: null,
      reason: null,
    };
  }

  // Plan à quota fini (Pro) → autorisé ssi volume projeté ≤ plafond.
  const projected = used + fileSize;
  const allowed = projected <= plan.ragQuotaBytes;
  return {
    allowed,
    ragAvailable: true,
    usedBytes: used,
    fileSizeBytes: fileSize,
    quotaBytes: plan.ragQuotaBytes,
    remainingBytes,
    reason: allowed ? null : 'QUOTA_DEPASSE',
  };
}

/** Octets → mégaoctets arrondis (messages utilisateur). */
function toMo(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/** Construit le message français de refus à partir d'une décision refusée. */
export function buildRagQuotaRefusalMessage(decision: RagQuotaDecision): string {
  if (decision.reason === 'PLAN_SANS_RAG') {
    return (
      'Le RAG vectoriel (import de documents) n\u2019est pas disponible sur votre plan actuel. ' +
      'Veuillez passer \u00e0 un plan sup\u00e9rieur (Pro ou Enterprise) pour activer cette fonctionnalit\u00e9.'
    );
  }
  const restant = decision.remainingBytes ?? 0;
  return (
    'Quota de documents RAG d\u00e9pass\u00e9. ' +
    `Volume utilis\u00e9 : ${toMo(decision.usedBytes)} Mo ; volume restant : ${toMo(restant)} Mo. ` +
    'Veuillez lib\u00e9rer de l\u2019espace ou passer \u00e0 un plan sup\u00e9rieur.'
  );
}

/**
 * Exception de refus de quota RAG portant la décision complète (volume utilisé + restant cohérents).
 */
export class RagQuotaExceededException extends ForbiddenException {
  constructor(public readonly decision: RagQuotaDecision) {
    super({
      message: buildRagQuotaRefusalMessage(decision),
      reason: decision.reason,
      usedBytes: decision.usedBytes,
      remainingBytes: decision.remainingBytes,
      quotaBytes: decision.quotaBytes,
    });
  }
}

@Injectable()
export class RagQuotaService {
  constructor(
    @InjectRepository(RagUsageEntity)
    private readonly usageRepo: Repository<RagUsageEntity>,
  ) {}

  /** Volume cumulé utilisé par le Tenant (0 si aucun enregistrement). */
  async getUsedBytes(tenantId: string): Promise<number> {
    const row = await this.usageRepo.findOne({ where: { tenantId } });
    return row ? Math.max(0, row.usedBytes) : 0;
  }

  /**
   * Évalue le quota RAG pour un import candidat sans lever d'exception. Charge le volume cumulé du
   * Tenant et renvoie une décision cohérente (volume utilisé + restant) que l'import soit autorisé
   * ou non.
   */
  async evaluate(
    tenantId: string,
    planCode: string,
    fileSizeBytes: number,
  ): Promise<RagQuotaDecision> {
    const plan = getPlan(planCode);
    const usedBytes = await this.getUsedBytes(tenantId);
    return evaluateRagQuota(plan, usedBytes, fileSizeBytes);
  }

  /**
   * Vérifie le quota RAG : renvoie la décision si l'import est autorisé, lève
   * `RagQuotaExceededException` (message FR + volume utilisé/restant) sinon (R2.1, R2.4).
   */
  async assertQuota(
    tenantId: string,
    planCode: string,
    fileSizeBytes: number,
  ): Promise<RagQuotaDecision> {
    const decision = await this.evaluate(tenantId, planCode, fileSizeBytes);
    if (!decision.allowed) {
      throw new RagQuotaExceededException(decision);
    }
    return decision;
  }
}
