/**
 * Conversion de devise — logique pure, sans flottant (unités mineures entières).
 *
 * Les taux sont exprimés en MICRO-UNITÉS : `rateMicro = round(rate × 1_000_000)`, où `rate` est
 * le nombre d'unités MAJEURES de la devise cible pour 1 unité MAJEURE de la devise source.
 * On évite ainsi toute dérive de flottant binaire.
 */
import { Currency, SUPPORTED_CURRENCIES, minorUnitDigits } from './money';

export const FX_SCALE = 1_000_000;

export interface FxRate {
  from: Currency;
  to: Currency;
  /** rate × 1_000_000 (entier strictement positif). */
  rateMicro: number;
}

function assertSupported(currency: Currency): void {
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new Error(`Devise non supportée: ${currency}`);
  }
}

/**
 * Convertit un montant (unités mineures de `from`) vers les unités mineures de `to`.
 * - `from === to` ⇒ identité (le montant est renvoyé tel quel) ;
 * - `rateMicro <= 0` ⇒ erreur ;
 * - arrondi DEMI-SUPÉRIEUR déterministe, en tenant compte des digits mineurs de chaque devise.
 */
export function convertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  rateMicro: number,
): number {
  if (!Number.isInteger(amountMinor)) {
    throw new Error('convertMinor: amountMinor doit être un entier');
  }
  assertSupported(from);
  assertSupported(to);
  if (!Number.isInteger(rateMicro) || rateMicro <= 0) {
    throw new Error('convertMinor: rateMicro doit être un entier > 0');
  }
  if (from === to) {
    return amountMinor;
  }

  const fromDigits = minorUnitDigits(from);
  const toDigits = minorUnitDigits(to);

  // toMinor = amountMinor × rate × 10^toDigits / 10^fromDigits
  //         = amountMinor × rateMicro × 10^toDigits / (FX_SCALE × 10^fromDigits)
  const numerator =
    BigInt(amountMinor) * BigInt(rateMicro) * 10n ** BigInt(toDigits);
  const denominator = BigInt(FX_SCALE) * 10n ** BigInt(fromDigits);

  return Number(halfUpDiv(numerator, denominator));
}

/** Division entière à arrondi demi-supérieur (vers +∞) déterministe. */
function halfUpDiv(numerator: bigint, denominator: bigint): bigint {
  const twiceNum = numerator * 2n;
  const twiceDen = denominator * 2n;
  // floor((numerator/denominator) + 0.5) = floor((2*num + den) / (2*den))
  const shifted = twiceNum + denominator;
  return floorDiv(shifted, twiceDen);
}

/** Division entière plancher (floor) pour BigInt, gérant correctement les négatifs. */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  const r = a % b;
  if (r !== 0n && (r < 0n) !== (b < 0n)) {
    return q - 1n;
  }
  return q;
}

/**
 * Table de taux de démonstration (MVP). `rate` = unités majeures cible pour 1 unité majeure source.
 * Substituable par un provider FX live en V2. Base : USD.
 */
const DEMO_RATE_TABLE: Record<string, number> = {
  // depuis USD
  'USD->CDF': 2700,
  'USD->XOF': 600,
  'USD->XAF': 600,
  'USD->NGN': 1600,
  'USD->GHS': 15,
  // vers USD
  'CDF->USD': 1 / 2700,
  'XOF->USD': 1 / 600,
  'XAF->USD': 1 / 600,
  'NGN->USD': 1 / 1600,
  'GHS->USD': 1 / 15,
  // zone CFA (parité de fait)
  'XOF->XAF': 1,
  'XAF->XOF': 1,
};

/** Construit la liste des taux de démonstration en micro-unités entières. */
export const DEMO_FX_RATES: readonly FxRate[] = Object.entries(DEMO_RATE_TABLE).map(
  ([key, rate]) => {
    const [from, to] = key.split('->') as [Currency, Currency];
    return { from, to, rateMicro: Math.round(rate * FX_SCALE) };
  },
);

/**
 * Renvoie le taux de démonstration (micro-unités) pour une paire de devises.
 * Identité (1_000_000) si `from === to` ; erreur si la paire est inconnue.
 */
export function getDemoRateMicro(from: Currency, to: Currency): number {
  assertSupported(from);
  assertSupported(to);
  if (from === to) {
    return FX_SCALE;
  }
  const found = DEMO_FX_RATES.find((r) => r.from === from && r.to === to);
  if (!found) {
    throw new Error(`Taux de change indisponible: ${from}->${to}`);
  }
  return found.rateMicro;
}
