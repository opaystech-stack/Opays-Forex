import { computeNetMargin, sumByCurrency } from './profitability';

describe('sumByCurrency', () => {
  it('agrège les montants entiers par devise', () => {
    const totals = sumByCurrency([
      { currency: 'USD', amountMinor: 500 },
      { currency: 'CDF', amountMinor: 1000 },
      { currency: 'USD', amountMinor: 250 },
    ]);
    expect(totals.get('USD')).toBe(750);
    expect(totals.get('CDF')).toBe(1000);
  });

  it('ignore les montants non entiers (jamais de flottant dans l’agrégat)', () => {
    const totals = sumByCurrency([
      { currency: 'USD', amountMinor: 500 },
      { currency: 'USD', amountMinor: 1.5 },
    ]);
    expect(totals.get('USD')).toBe(500);
  });

  it('série vide → map vide', () => {
    expect(sumByCurrency([]).size).toBe(0);
  });
});

describe('computeNetMargin', () => {
  it('marge nette = Σ Ventes − Σ Dépenses, par devise, en entiers', () => {
    const margin = computeNetMargin(
      [
        { currency: 'USD', amountMinor: 1000 },
        { currency: 'USD', amountMinor: 500 },
        { currency: 'CDF', amountMinor: 30000 },
      ],
      [
        { currency: 'USD', amountMinor: 400 },
        { currency: 'CDF', amountMinor: 5000 },
      ],
    );
    expect(margin).toEqual([
      { currency: 'CDF', amountMinor: 25000 },
      { currency: 'USD', amountMinor: 1100 },
    ]);
  });

  it('marge négative quand les Dépenses excèdent les Ventes', () => {
    const margin = computeNetMargin(
      [{ currency: 'USD', amountMinor: 100 }],
      [{ currency: 'USD', amountMinor: 300 }],
    );
    expect(margin).toEqual([{ currency: 'USD', amountMinor: -200 }]);
  });

  it('inclut une devise présente uniquement dans les Dépenses', () => {
    const margin = computeNetMargin(
      [{ currency: 'USD', amountMinor: 1000 }],
      [{ currency: 'CDF', amountMinor: 5000 }],
    );
    expect(margin).toEqual([
      { currency: 'CDF', amountMinor: -5000 },
      { currency: 'USD', amountMinor: 1000 },
    ]);
  });

  it('aucune Vente ni Dépense → aucune entrée', () => {
    expect(computeNetMargin([], [])).toEqual([]);
  });

  it('résultat déterministe trié par devise', () => {
    const margin = computeNetMargin(
      [
        { currency: 'USD', amountMinor: 1 },
        { currency: 'CDF', amountMinor: 1 },
      ],
      [],
    );
    expect(margin.map((m) => m.currency)).toEqual(['CDF', 'USD']);
  });
});
