import { computeSale } from './sale-calculator';

describe('computeSale', () => {
  it('calcule le total d\'une vente simple', () => {
    // 3 robes à 25,00 USD = 75,00 USD
    const r = computeSale({
      currency: 'USD',
      lines: [{ productId: 'p1', quantity: 3, unitPriceMinor: 2500 }],
    });
    expect(r.subtotalMinor).toBe(7500);
    expect(r.totalMinor).toBe(7500);
    expect(r.lines[0].lineTotalMinor).toBe(7500);
  });

  it('applique une remise de ligne', () => {
    const r = computeSale({
      currency: 'USD',
      lines: [{ productId: 'p1', quantity: 2, unitPriceMinor: 1000, lineDiscountMinor: 300 }],
    });
    // 2×1000 − 300 = 1700
    expect(r.lines[0].lineTotalMinor).toBe(1700);
    expect(r.totalMinor).toBe(1700);
  });

  it('applique une remise globale', () => {
    const r = computeSale({
      currency: 'USD',
      lines: [
        { productId: 'p1', quantity: 1, unitPriceMinor: 5000 },
        { productId: 'p2', quantity: 2, unitPriceMinor: 2500 },
      ],
      discountMinor: 1000,
    });
    // sous-total = 5000 + 5000 = 10000 ; total = 10000 − 1000 = 9000
    expect(r.subtotalMinor).toBe(10000);
    expect(r.totalMinor).toBe(9000);
  });

  it('ne descend jamais sous zéro (remise > montant)', () => {
    const r = computeSale({
      currency: 'USD',
      lines: [{ productId: 'p1', quantity: 1, unitPriceMinor: 1000, lineDiscountMinor: 5000 }],
    });
    expect(r.lines[0].lineTotalMinor).toBe(0);
    expect(r.totalMinor).toBe(0);
  });

  it('gère une remise globale supérieure au sous-total', () => {
    const r = computeSale({
      currency: 'USD',
      lines: [{ productId: 'p1', quantity: 1, unitPriceMinor: 1000 }],
      discountMinor: 5000,
    });
    expect(r.totalMinor).toBe(0);
  });

  it('rejette une vente sans ligne', () => {
    expect(() => computeSale({ currency: 'USD', lines: [] })).toThrow();
  });

  it('rejette une quantité nulle ou négative', () => {
    expect(() =>
      computeSale({ currency: 'USD', lines: [{ productId: 'p1', quantity: 0, unitPriceMinor: 100 }] }),
    ).toThrow();
    expect(() =>
      computeSale({ currency: 'USD', lines: [{ productId: 'p1', quantity: -1, unitPriceMinor: 100 }] }),
    ).toThrow();
  });

  it('rejette un prix négatif et une remise négative', () => {
    expect(() =>
      computeSale({ currency: 'USD', lines: [{ productId: 'p1', quantity: 1, unitPriceMinor: -100 }] }),
    ).toThrow();
    expect(() =>
      computeSale({ currency: 'USD', lines: [{ productId: 'p1', quantity: 1, unitPriceMinor: 100, lineDiscountMinor: -5 }] }),
    ).toThrow();
  });

  it('rejette une remise globale négative', () => {
    expect(() =>
      computeSale({ currency: 'USD', lines: [{ productId: 'p1', quantity: 1, unitPriceMinor: 100 }], discountMinor: -10 }),
    ).toThrow();
  });
});
