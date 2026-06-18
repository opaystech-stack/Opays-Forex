import { findInactiveCustomers, recommendReorderQty } from './recommendations';

describe('recommendReorderQty', () => {
  it('recommande de couvrir la demande du délai + sécurité', () => {
    // 2/j × (28+7) = 70 ; stock 10 → commander 60
    expect(
      recommendReorderQty({ dailyVelocity: 2, currentStock: 10, leadTimeDays: 28, safetyDays: 7 }),
    ).toBe(60);
  });

  it('ne recommande rien si le stock couvre déjà la demande', () => {
    expect(
      recommendReorderQty({ dailyVelocity: 1, currentStock: 100, leadTimeDays: 28, safetyDays: 7 }),
    ).toBe(0);
  });

  it('arrondit au supérieur', () => {
    // 0.5/j × 30 = 15 ; stock 0 → 15
    expect(
      recommendReorderQty({ dailyVelocity: 0.5, currentStock: 0, leadTimeDays: 23, safetyDays: 7 }),
    ).toBe(15);
  });

  it('renvoie 0 si aucune vente', () => {
    expect(
      recommendReorderQty({ dailyVelocity: 0, currentStock: 0, leadTimeDays: 28, safetyDays: 7 }),
    ).toBe(0);
  });
});

describe('findInactiveCustomers', () => {
  const now = new Date('2025-06-30T00:00:00Z');

  it('retient les clients sans achat récent ou jamais', () => {
    const customers = [
      { id: 'a', name: 'Actif', lastPurchaseAt: new Date('2025-06-25T00:00:00Z') },
      { id: 'b', name: 'Inactif', lastPurchaseAt: new Date('2025-04-01T00:00:00Z') },
      { id: 'c', name: 'Jamais', lastPurchaseAt: null },
    ];
    const inactive = findInactiveCustomers(customers, now, 30);
    expect(inactive.map((c) => c.id).sort()).toEqual(['b', 'c']);
  });
});
