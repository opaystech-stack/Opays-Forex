import { matchItems, parseOrderItems } from './order-parser';

describe('parseOrderItems', () => {
  it('extrait quantités (chiffres) et libellés multi-articles', () => {
    const items = parseOrderItems('Bonjour, je veux 2 robes rouges et 1 perle bleue');
    expect(items).toEqual([
      { quantity: 2, query: 'robes rouges' },
      { quantity: 1, query: 'perle bleue' },
    ]);
  });

  it('gère les quantités en lettres et le séparateur virgule', () => {
    const items = parseOrderItems('deux robes rouges, une perle bleue');
    expect(items[0]).toEqual({ quantity: 2, query: 'robes rouges' });
    expect(items[1]).toEqual({ quantity: 1, query: 'perle bleue' });
  });

  it('quantité par défaut = 1', () => {
    const items = parseOrderItems('perle bleue');
    expect(items).toEqual([{ quantity: 1, query: 'perle bleue' }]);
  });
});

describe('matchItems', () => {
  const products = [
    { id: 'p1', name: 'Robe rouge M', sellingPriceMinor: 2500, currency: 'USD' },
    { id: 'p2', name: 'Perle bleue', sellingPriceMinor: 500, currency: 'USD' },
  ];

  it('rapproche les libellés du catalogue (pluriels gérés)', () => {
    const parsed = parseOrderItems('2 robes rouges et 1 perle bleue');
    const res = matchItems(parsed, products);
    expect(res.allMatched).toBe(true);
    expect(res.items[0]).toMatchObject({ productId: 'p1', quantity: 2, unitPriceMinor: 2500, matched: true });
    expect(res.items[1]).toMatchObject({ productId: 'p2', quantity: 1, unitPriceMinor: 500, matched: true });
  });

  it('signale les items non rapprochés', () => {
    const parsed = parseOrderItems('3 chaussures vertes');
    const res = matchItems(parsed, products);
    expect(res.allMatched).toBe(false);
    expect(res.items[0].matched).toBe(false);
    expect(res.items[0].productId).toBeUndefined();
  });
});
