import { MIN_PREMIUM_MINOR, quotePremiumMinor } from './insurance-math';

describe('quotePremiumMinor', () => {
  it('calcule une prime annuelle déterministe (THEFT, high)', () => {
    // 1 000 000 × 0.08 × 1.5 × (365/365) = 120 000
    expect(
      quotePremiumMinor({
        coverageType: 'THEFT',
        insuredAmountMinor: 1_000_000,
        termDays: 365,
        riskBand: 'high',
      }),
    ).toBe(120_000);
  });

  it('calcule une prime annuelle déterministe (STOCK_DAMAGE, low)', () => {
    // 1 000 000 × 0.05 × 0.8 × 1 = 40 000
    expect(
      quotePremiumMinor({
        coverageType: 'STOCK_DAMAGE',
        insuredAmountMinor: 1_000_000,
        termDays: 365,
        riskBand: 'low',
      }),
    ).toBe(40_000);
  });

  it('applique le prorata de durée', () => {
    const full = quotePremiumMinor({
      coverageType: 'CREDIT_DEFAULT',
      insuredAmountMinor: 1_000_000,
      termDays: 365,
      riskBand: 'medium',
    });
    const half = quotePremiumMinor({
      coverageType: 'CREDIT_DEFAULT',
      insuredAmountMinor: 1_000_000,
      termDays: 182,
      riskBand: 'medium',
    });
    expect(full).toBe(120_000);
    // 182/365 du plein, arrondi déterministe.
    expect(half).toBe(59_836);
  });

  it('respecte un ordre croissant selon la bande de risque', () => {
    const base = {
      coverageType: 'THEFT' as const,
      insuredAmountMinor: 1_000_000,
      termDays: 365,
    };
    const low = quotePremiumMinor({ ...base, riskBand: 'low' });
    const medium = quotePremiumMinor({ ...base, riskBand: 'medium' });
    const high = quotePremiumMinor({ ...base, riskBand: 'high' });
    expect(low).toBeLessThan(medium);
    expect(medium).toBeLessThan(high);
  });

  it('applique la prime plancher pour des montants minuscules', () => {
    expect(
      quotePremiumMinor({
        coverageType: 'STOCK_DAMAGE',
        insuredAmountMinor: 1,
        termDays: 1,
        riskBand: 'low',
      }),
    ).toBe(MIN_PREMIUM_MINOR);
  });

  it('rejette les entrées invalides', () => {
    expect(() =>
      quotePremiumMinor({
        coverageType: 'THEFT',
        insuredAmountMinor: 0,
        termDays: 365,
        riskBand: 'low',
      }),
    ).toThrow();
    expect(() =>
      quotePremiumMinor({
        coverageType: 'THEFT',
        insuredAmountMinor: 1000,
        termDays: 0,
        riskBand: 'low',
      }),
    ).toThrow();
    expect(() =>
      quotePremiumMinor({
        coverageType: 'UNKNOWN' as any,
        insuredAmountMinor: 1000,
        termDays: 365,
        riskBand: 'low',
      }),
    ).toThrow();
    expect(() =>
      quotePremiumMinor({
        coverageType: 'THEFT',
        insuredAmountMinor: 1000,
        termDays: 365,
        riskBand: 'extreme' as any,
      }),
    ).toThrow();
  });
});
