import { scoreCredit } from './credit-score';

describe('scoreCredit — vecteurs de parité figés (Annexe A)', () => {
  it('V1 commerçant sain → score 868 / A / low / 170000 / 90', () => {
    const r = scoreCredit({
      monthlySalesMinor: [100000, 110000, 105000, 120000, 115000, 130000],
      returnsRate: 0.03,
      stockoutRate: 0.05,
      creditRepaymentRate: 0.95,
      monthsActive: 12,
      currency: 'USD',
    });
    expect(r.score).toBe(868);
    expect(r.grade).toBe('A');
    expect(r.riskBand).toBe('low');
    expect(r.maxLoanMinor).toBe(170000);
    expect(r.recommendedTermDays).toBe(90);
  });

  it('V2 jeune/instable → score 323 / E / high / 0 / 0', () => {
    const r = scoreCredit({
      monthlySalesMinor: [0, 50000, 0, 80000],
      returnsRate: 0.2,
      stockoutRate: 0.3,
      creditRepaymentRate: 0.5,
      monthsActive: 4,
    });
    expect(r.score).toBe(323);
    expect(r.grade).toBe('E');
    expect(r.riskBand).toBe('high');
    expect(r.maxLoanMinor).toBe(0);
    expect(r.recommendedTermDays).toBe(0);
  });

  it('V3 limites → score 900 / A / low / 150000 / 90', () => {
    const r = scoreCredit({
      monthlySalesMinor: [100000, 100000, 100000, 100000, 100000, 100000],
      returnsRate: 0.0,
      stockoutRate: 0.0,
      creditRepaymentRate: 1.0,
      monthsActive: 24,
    });
    expect(r.score).toBe(900);
    expect(r.grade).toBe('A');
    expect(r.riskBand).toBe('low');
    expect(r.maxLoanMinor).toBe(150000);
    expect(r.recommendedTermDays).toBe(90);
  });
});

describe('scoreCredit — entrées invalides', () => {
  it('rejette une liste de ventes vide', () => {
    expect(() =>
      scoreCredit({
        monthlySalesMinor: [],
        returnsRate: 0.1,
        stockoutRate: 0.1,
        creditRepaymentRate: 0.9,
        monthsActive: 12,
      }),
    ).toThrow();
  });

  it('rejette un taux hors [0, 1]', () => {
    expect(() =>
      scoreCredit({
        monthlySalesMinor: [100000, 100000],
        returnsRate: 1.5,
        stockoutRate: 0.1,
        creditRepaymentRate: 0.9,
        monthsActive: 12,
      }),
    ).toThrow();
  });

  it('rejette des ventes négatives et une ancienneté négative', () => {
    expect(() =>
      scoreCredit({
        monthlySalesMinor: [-100, 100000],
        returnsRate: 0.1,
        stockoutRate: 0.1,
        creditRepaymentRate: 0.9,
        monthsActive: 12,
      }),
    ).toThrow();
    expect(() =>
      scoreCredit({
        monthlySalesMinor: [100000],
        returnsRate: 0.1,
        stockoutRate: 0.1,
        creditRepaymentRate: 0.9,
        monthsActive: -1,
      }),
    ).toThrow();
  });

  it('produit un score borné dans [0, 1000]', () => {
    const r = scoreCredit({
      monthlySalesMinor: [100000, 100000, 100000, 100000, 100000, 100000],
      returnsRate: 0,
      stockoutRate: 0,
      creditRepaymentRate: 1,
      monthsActive: 24,
    });
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(1000);
  });
});
