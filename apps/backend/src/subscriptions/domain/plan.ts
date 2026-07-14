import { FeatureKey } from './feature';

/**
 * Catalogue des plans d'abonnement OpaysBiz (logique pure, testable, sans dépendance framework).
 *
 * Montants en unités mineures entières. `-1` signifie « illimité » pour un quota.
 */
export interface PlanDefinition {
  code: PlanCode;
  name: string;
  priceMonthlyMinor: number;
  currency: string;
  features: FeatureKey[];
  maxStores: number;
  maxUsers: number;
  maxApiKeys: number;
  /**
   * Quota cumulé de documents RAG vectoriel, en octets. `-1` = illimité ;
   * `0` = fonctionnalité indisponible (cf. `rag_vectoriel` absente des `features`).
   */
  ragQuotaBytes: number;
}

/** Quota_RAG du plan Pro : 50 Mo exprimés en octets (50 × 1024 × 1024). */
export const RAG_QUOTA_PRO_BYTES = 50 * 1024 * 1024;

export type PlanCode = 'FREE' | 'PRO' | 'ENTERPRISE';

export const PLAN_CODES: PlanCode[] = ['FREE', 'PRO', 'ENTERPRISE'];

/** Plan attribué par défaut (MVP pilote : accès complet, gating vérifiable en changeant de plan). */
export const DEFAULT_PLAN_CODE: PlanCode = 'ENTERPRISE';

const PLANS: Record<PlanCode, PlanDefinition> = {
  FREE: {
    code: 'FREE',
    name: 'Gratuit',
    priceMonthlyMinor: 0,
    currency: 'USD',
    features: [],
    maxStores: 1,
    maxUsers: 2,
    maxApiKeys: 0,
    ragQuotaBytes: 0,
  },
  PRO: {
    code: 'PRO',
    name: 'Pro',
    priceMonthlyMinor: 2900,
    currency: 'USD',
    features: ['multi_store', 'ai_assistant', 'rag_vectoriel', 'whatsapp', 'advanced_reports', 'physical_printing', 'barcode_scanner'],
    maxStores: 5,
    maxUsers: 15,
    maxApiKeys: 3,
    ragQuotaBytes: RAG_QUOTA_PRO_BYTES,
  },
  ENTERPRISE: {
    code: 'ENTERPRISE',
    name: 'Enterprise',
    priceMonthlyMinor: 9900,
    currency: 'USD',
    features: [
      'multi_store',
      'ai_assistant',
      'rag_vectoriel',
      'ai_agents',
      'whatsapp',
      'public_api',
      'webhooks',
      'financial_services',
      'advanced_reports',
      'physical_printing',
      'whatsapp_orders_auto',
      'stock_replenishment',
      'barcode_scanner',
    ],
    maxStores: -1,
    maxUsers: -1,
    maxApiKeys: -1,
    ragQuotaBytes: -1,
  },
};

/** Vrai si `code` correspond à un plan connu. */
export function isPlanCode(code: string): code is PlanCode {
  return (PLAN_CODES as string[]).includes(code);
}

/** Définition d'un plan ; lève une erreur si le code est inconnu. */
export function getPlan(code: string): PlanDefinition {
  if (!isPlanCode(code)) {
    throw new Error(`Plan inconnu: ${code}`);
  }
  return PLANS[code];
}

/** Catalogue complet (ordre Free → Pro → Enterprise). */
export function listPlans(): PlanDefinition[] {
  return PLAN_CODES.map((c) => PLANS[c]);
}

/** Vrai si le plan inclut la fonctionnalité demandée. */
export function planIncludesFeature(plan: PlanDefinition, feature: FeatureKey): boolean {
  return plan.features.includes(feature);
}

/** Vrai si l'usage `used` reste dans la limite `limit` (`-1` = illimité). */
export function isWithinQuota(used: number, limit: number): boolean {
  return limit === -1 || used < limit;
}
