import {
  convertMinor,
  DEMO_FX_RATES,
  FX_SCALE,
  getDemoRateMicro,
} from './currency';
import { Currency } from './money';

describe('convertMinor', () => {
  it('renvoie le montant identique quand from === to (identité)', () => {
    expect(convertMinor(2500, 'USD', 'USD', FX_SCALE)).toBe(2500);
    expect(convertMinor(170000, 'XOF', 'XOF', 123)).toBe(170000);
  });

  it('convertit USD→XOF (2 digits → 0 digit) sans dérive de flottant', () => {
    // 2500 minor = 25.00 USD ; taux 600 → 15000 XOF (pas de centime).
    const rateMicro = getDemoRateMicro('USD', 'XOF');
    expect(rateMicro).toBe(600_000_000);
    expect(convertMinor(2500, 'USD', 'XOF', rateMicro)).toBe(15000);
  });

  it('convertit XOF→USD (0 digit → 2 digits)', () => {
    // 15000 XOF ≈ 25.00 USD = 2500 minor. Le taux inverse de démonstration (1/600) est arrondi
    // au micro entier le plus proche (1667), d'où une dérive d'au plus 1 unité mineure : la
    // conversion reste exacte vis-à-vis du taux fourni, à l'arrondi près.
    const rateMicro = getDemoRateMicro('XOF', 'USD');
    expect(Math.abs(convertMinor(15000, 'XOF', 'USD', rateMicro) - 2500)).toBeLessThanOrEqual(1);
  });

  it('convertit avec un taux exact sans aucune dérive (XOF→USD à 1/500)', () => {
    // Taux exact représentable en micro (1 USD = 500 XOF ⇒ inverse 2000 micro) : 15000 XOF → 30.00 USD.
    expect(convertMinor(15000, 'XOF', 'USD', 2000)).toBe(3000);
  });

  it('applique un arrondi demi-supérieur déterministe', () => {
    // amount 1 USD-minor, taux 1.5 → 1.5 minor → arrondi à 2 (demi-supérieur).
    expect(convertMinor(1, 'USD', 'CDF', 1_500_000)).toBe(2);
    // amount 1 USD-minor, taux 1.4 → 1.4 minor → arrondi à 1.
    expect(convertMinor(1, 'USD', 'CDF', 1_400_000)).toBe(1);
  });

  it('rejette un taux <= 0', () => {
    expect(() => convertMinor(100, 'USD', 'XOF', 0)).toThrow();
    expect(() => convertMinor(100, 'USD', 'XOF', -5)).toThrow();
  });

  it('rejette un montant non entier et une devise non supportée', () => {
    expect(() => convertMinor(10.5, 'USD', 'XOF', FX_SCALE)).toThrow();
    expect(() => convertMinor(100, 'EUR' as Currency, 'XOF', FX_SCALE)).toThrow();
  });

  it('propriété A→B→C cohérente à l\'arrondi près', () => {
    // USD → CDF → USD doit revenir proche de l'origine. Les taux de démonstration stockent des
    // inverses arrondis au micro entier (1/2700 ≈ 370 micro), dont la granularité relative borne
    // la dérive du round-trip : on tolère donc un écart relatif (≤ 0.5 % + 1 unité).
    const usdToCdf = getDemoRateMicro('USD', 'CDF');
    const cdfToUsd = getDemoRateMicro('CDF', 'USD');
    const start = 100000; // 1000.00 USD
    const inCdf = convertMinor(start, 'USD', 'CDF', usdToCdf);
    const back = convertMinor(inCdf, 'CDF', 'USD', cdfToUsd);
    const tolerance = Math.ceil(start * 0.005) + 1;
    expect(Math.abs(back - start)).toBeLessThanOrEqual(tolerance);
  });

  it('round-trip EXACT avec une paire de taux mutuellement inverses', () => {
    // Avec des taux exacts et mutuellement inverses (×2 et ÷2), le round-trip est exact.
    const start = 100000;
    const up = convertMinor(start, 'USD', 'CDF', 2_000_000); // ×2
    const back = convertMinor(up, 'CDF', 'USD', 500_000); // ÷2
    expect(back).toBe(start);
  });
});

describe('DEMO_FX_RATES', () => {
  it('exprime tous les taux en micro-unités entières strictement positives', () => {
    for (const r of DEMO_FX_RATES) {
      expect(Number.isInteger(r.rateMicro)).toBe(true);
      expect(r.rateMicro).toBeGreaterThan(0);
    }
  });

  it('getDemoRateMicro renvoie l\'identité et lève sur paire inconnue', () => {
    expect(getDemoRateMicro('USD', 'USD')).toBe(FX_SCALE);
    expect(() => getDemoRateMicro('GHS', 'NGN')).toThrow();
  });
});
