import {
  DEFAULT_PLAN_CODE,
  getPlan,
  isPlanCode,
  isWithinQuota,
  listPlans,
  planIncludesFeature,
  RAG_QUOTA_PRO_BYTES,
} from './plan';

describe('catalogue de plans', () => {
  it('liste les trois plans dans l\'ordre Free → Pro → Enterprise', () => {
    expect(listPlans().map((p) => p.code)).toEqual(['FREE', 'PRO', 'ENTERPRISE']);
  });

  it('reconnaît les codes valides et rejette les inconnus', () => {
    expect(isPlanCode('PRO')).toBe(true);
    expect(isPlanCode('ULTRA')).toBe(false);
    expect(() => getPlan('ULTRA')).toThrow(/Plan inconnu/);
  });

  it('FREE n\'inclut aucune fonctionnalité premium', () => {
    const free = getPlan('FREE');
    expect(free.features).toEqual([]);
    expect(planIncludesFeature(free, 'ai_agents')).toBe(false);
    expect(planIncludesFeature(free, 'whatsapp')).toBe(false);
  });

  it('PRO inclut assistant/WhatsApp mais pas les agents ni les services financiers', () => {
    const pro = getPlan('PRO');
    expect(planIncludesFeature(pro, 'ai_assistant')).toBe(true);
    expect(planIncludesFeature(pro, 'whatsapp')).toBe(true);
    expect(planIncludesFeature(pro, 'ai_agents')).toBe(false);
    expect(planIncludesFeature(pro, 'financial_services')).toBe(false);
  });

  it('RAG vectoriel : absent en Gratuit, présent en Pro et Enterprise', () => {
    expect(planIncludesFeature(getPlan('FREE'), 'rag_vectoriel')).toBe(false);
    expect(planIncludesFeature(getPlan('PRO'), 'rag_vectoriel')).toBe(true);
    expect(planIncludesFeature(getPlan('ENTERPRISE'), 'rag_vectoriel')).toBe(true);
  });

  it('Quota_RAG : 0 en Gratuit, 50 Mo en Pro, illimité (-1) en Enterprise', () => {
    expect(getPlan('FREE').ragQuotaBytes).toBe(0);
    expect(getPlan('PRO').ragQuotaBytes).toBe(RAG_QUOTA_PRO_BYTES);
    expect(getPlan('PRO').ragQuotaBytes).toBe(50 * 1024 * 1024);
    expect(getPlan('ENTERPRISE').ragQuotaBytes).toBe(-1);
  });

  it('ENTERPRISE inclut toutes les fonctionnalités et des quotas illimités', () => {
    const ent = getPlan('ENTERPRISE');
    expect(planIncludesFeature(ent, 'ai_agents')).toBe(true);
    expect(planIncludesFeature(ent, 'public_api')).toBe(true);
    expect(planIncludesFeature(ent, 'financial_services')).toBe(true);
    expect(ent.maxStores).toBe(-1);
    expect(ent.maxUsers).toBe(-1);
  });

  it('plan par défaut = ENTERPRISE (pilote MVP)', () => {
    expect(DEFAULT_PLAN_CODE).toBe('ENTERPRISE');
  });
});

describe('isWithinQuota', () => {
  it('autorise tant que l\'usage est strictement sous la limite', () => {
    expect(isWithinQuota(0, 1)).toBe(true);
    expect(isWithinQuota(1, 1)).toBe(false);
    expect(isWithinQuota(4, 5)).toBe(true);
    expect(isWithinQuota(5, 5)).toBe(false);
  });

  it('illimité (-1) autorise toujours', () => {
    expect(isWithinQuota(0, -1)).toBe(true);
    expect(isWithinQuota(10_000, -1)).toBe(true);
  });
});
