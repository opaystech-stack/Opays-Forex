/**
 * Micro-assurance — logique PURE de tarification (prime déterministe, unités mineures entières).
 *
 * prime = insuredAmount × baseRate(coverage) × riskFactor(riskBand) × (termDays / 365)
 * arrondie demi-supérieur, jamais inférieure à la prime plancher.
 */

export type CoverageType =
  | 'STOCK_DAMAGE'
  | 'THEFT'
  | 'CREDIT_DEFAULT'
  | 'BUSINESS_INTERRUPTION';

export type RiskBand = 'low' | 'medium' | 'high';

export const COVERAGE_TYPES: readonly CoverageType[] = [
  'STOCK_DAMAGE',
  'THEFT',
  'CREDIT_DEFAULT',
  'BUSINESS_INTERRUPTION',
];

/** Taux annuel de base par couverture, en micro-unités (rate × 1_000_000). Documenté. */
export const BASE_RATE_MICRO: Record<CoverageType, number> = {
  STOCK_DAMAGE: 50_000, // 5.0 % / an
  THEFT: 80_000, // 8.0 % / an
  CREDIT_DEFAULT: 120_000, // 12.0 % / an
  BUSINESS_INTERRUPTION: 100_000, // 10.0 % / an
};

/** Facteur de risque par bande, en micro-unités. */
export const RISK_FACTOR_MICRO: Record<RiskBand, number> = {
  low: 800_000, // 0.8
  medium: 1_000_000, // 1.0
  high: 1_500_000, // 1.5
};

/** Prime plancher (unités mineures). */
export const MIN_PREMIUM_MINOR = 100;

const RATE_SCALE = 1_000_000;
const DAYS_PER_YEAR = 365;

export interface QuoteParams {
  coverageType: CoverageType;
  insuredAmountMinor: number;
  termDays: number;
  riskBand: RiskBand;
}

/** Division entière à arrondi demi-supérieur (vers +∞) déterministe (BigInt). */
function halfUpDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** Calcule la prime (unités mineures) pour une couverture, montant, durée et bande de risque. */
export function quotePremiumMinor(params: QuoteParams): number {
  const { coverageType, insuredAmountMinor, termDays, riskBand } = params;

  if (!COVERAGE_TYPES.includes(coverageType)) {
    throw new Error(`Couverture invalide: ${coverageType}`);
  }
  if (!(riskBand in RISK_FACTOR_MICRO)) {
    throw new Error(`Bande de risque invalide: ${riskBand}`);
  }
  if (!Number.isInteger(insuredAmountMinor) || insuredAmountMinor <= 0) {
    throw new Error('insuredAmountMinor doit être un entier > 0');
  }
  if (!Number.isInteger(termDays) || termDays <= 0) {
    throw new Error('termDays doit être un entier > 0');
  }

  const baseRateMicro = BASE_RATE_MICRO[coverageType];
  const riskFactorMicro = RISK_FACTOR_MICRO[riskBand];

  const numerator =
    BigInt(insuredAmountMinor) *
    BigInt(baseRateMicro) *
    BigInt(riskFactorMicro) *
    BigInt(termDays);
  const denominator = BigInt(RATE_SCALE) * BigInt(RATE_SCALE) * BigInt(DAYS_PER_YEAR);

  const premium = Number(halfUpDiv(numerator, denominator));
  return Math.max(premium, MIN_PREMIUM_MINOR);
}
