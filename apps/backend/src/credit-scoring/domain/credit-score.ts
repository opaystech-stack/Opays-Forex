/**
 * Moteur de scoring de crédit — logique PURE, déterministe et explicable (PAS de boîte noire).
 *
 * Réplique EXACTE de l'algorithme partagé avec le service IA Python (`scoring.py`).
 * Voir « Annexe A » du spec Phase 11 : les deux implémentations DOIVENT produire le MÊME score
 * entier pour les mêmes entrées (vecteurs de parité figés).
 */

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E';
export type RiskBand = 'low' | 'medium' | 'high';

export interface CreditScoreFeatures {
  monthlySalesMinor: number[];
  returnsRate: number;
  stockoutRate: number;
  creditRepaymentRate: number;
  monthsActive: number;
  currency?: string;
}

export interface CreditScoreFactor {
  name: string;
  impact: number;
  value: number;
}

export interface CreditScoreResult {
  score: number;
  grade: Grade;
  riskBand: RiskBand;
  maxLoanMinor: number;
  recommendedTermDays: number;
  factors: CreditScoreFactor[];
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function populationStdDev(xs: number[]): number {
  if (xs.length === 0) return 0;
  const m = mean(xs);
  const variance = mean(xs.map((x) => (x - m) * (x - m)));
  return Math.sqrt(variance);
}

const GRADE_MULT: Record<Grade, number> = { A: 1.5, B: 1.0, C: 0.5, D: 0, E: 0 };
const GRADE_TERM: Record<Grade, number> = { A: 90, B: 60, C: 30, D: 0, E: 0 };

function validate(features: CreditScoreFeatures): void {
  const { monthlySalesMinor, returnsRate, stockoutRate, creditRepaymentRate, monthsActive } =
    features;
  if (!Array.isArray(monthlySalesMinor) || monthlySalesMinor.length === 0) {
    throw new Error('monthlySalesMinor doit être une liste non vide');
  }
  for (const v of monthlySalesMinor) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      throw new Error('monthlySalesMinor doit contenir des nombres >= 0');
    }
  }
  for (const [label, v] of [
    ['returnsRate', returnsRate],
    ['stockoutRate', stockoutRate],
    ['creditRepaymentRate', creditRepaymentRate],
  ] as const) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
      throw new Error(`${label} doit être dans [0, 1]`);
    }
  }
  if (typeof monthsActive !== 'number' || !Number.isFinite(monthsActive) || monthsActive < 0) {
    throw new Error('monthsActive doit être >= 0');
  }
}

function gradeFor(score: number): Grade {
  if (score >= 800) return 'A';
  if (score >= 650) return 'B';
  if (score >= 500) return 'C';
  if (score >= 350) return 'D';
  return 'E';
}

function riskBandFor(grade: Grade): RiskBand {
  if (grade === 'A' || grade === 'B') return 'low';
  if (grade === 'C') return 'medium';
  return 'high';
}

/** Calcule le score de crédit (0..1000), le grade, la bande de risque, le plafond et la durée. */
export function scoreCredit(features: CreditScoreFeatures): CreditScoreResult {
  validate(features);

  const sales = features.monthlySalesMinor;

  // 1) Régularité des ventes (poids 0.30).
  const m = mean(sales);
  const cv = m > 0 ? populationStdDev(sales) / m : 1;
  const fRegularite = clamp01(1 - cv);

  // 2) Tendance (poids 0.20) — 2nde moitié vs 1re moitié.
  const n = sales.length;
  const half = Math.floor(n / 2);
  const firstHalf = sales.slice(0, half);
  const secondHalf = sales.slice(half, n);
  const a = mean(firstHalf);
  const b = mean(secondHalf);
  const ratio = a > 0 ? (b - a) / a : 0;
  const fTendance = clamp01(0.5 + 0.5 * clamp(ratio, -1, 1));

  // 3..5) Qualité opérationnelle / crédit.
  const fRetours = clamp01(1 - features.returnsRate);
  const fRupture = clamp01(1 - features.stockoutRate);
  const fRemboursement = clamp01(features.creditRepaymentRate);

  // Somme pondérée et maturité.
  const weighted =
    0.3 * fRegularite +
    0.2 * fTendance +
    0.15 * fRetours +
    0.15 * fRupture +
    0.2 * fRemboursement;
  const maturity = clamp01(features.monthsActive / 6);
  const raw = weighted * maturity;
  const score = Math.floor(1000 * raw + 0.5);

  const grade = gradeFor(score);
  const riskBand = riskBandFor(grade);
  const maxLoanMinor = Math.floor(m * GRADE_MULT[grade]);
  const recommendedTermDays = GRADE_TERM[grade];

  return {
    score,
    grade,
    riskBand,
    maxLoanMinor,
    recommendedTermDays,
    factors: [
      { name: 'ventes_regulieres', impact: 0.3, value: fRegularite },
      { name: 'tendance_ventes', impact: 0.2, value: fTendance },
      { name: 'taux_retours', impact: 0.15, value: fRetours },
      { name: 'rupture_stock', impact: 0.15, value: fRupture },
      { name: 'remboursement_credit', impact: 0.2, value: fRemboursement },
    ],
  };
}
