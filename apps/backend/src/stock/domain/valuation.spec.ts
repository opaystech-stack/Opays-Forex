import { currentQuantity, InventoryMovement, valuate } from './valuation';

describe('currentQuantity', () => {
  it('somme les entrées et sorties', () => {
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 50, unitCostMinor: 200 },
      { type: 'OUT', quantity: 20 },
      { type: 'IN', quantity: 10, unitCostMinor: 220 },
    ];
    expect(currentQuantity(mv)).toBe(40);
  });

  it('gère les ajustements signés', () => {
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 30, unitCostMinor: 100 },
      { type: 'ADJUSTMENT', quantity: -5 },
      { type: 'ADJUSTMENT', quantity: 2 },
    ];
    expect(currentQuantity(mv)).toBe(27);
  });
});

describe('valuate FIFO', () => {
  it('consomme les plus anciens lots en premier', () => {
    // 50 @ 200 puis 50 @ 300, on sort 60 → 50@200 + 10@300 = 13000 de COGS
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 50, unitCostMinor: 200 },
      { type: 'IN', quantity: 50, unitCostMinor: 300 },
      { type: 'OUT', quantity: 60 },
    ];
    const r = valuate(mv, 'fifo');
    expect(r.remainingQty).toBe(40); // 40 @ 300
    expect(r.cogsMinor).toBe(50 * 200 + 10 * 300); // 13000
    expect(r.remainingValueMinor).toBe(40 * 300); // 12000
    expect(r.avgUnitCostMinor).toBe(300);
  });

  it('lève une erreur si stock insuffisant', () => {
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 5, unitCostMinor: 100 },
      { type: 'OUT', quantity: 10 },
    ];
    expect(() => valuate(mv, 'fifo')).toThrow(/insuffisant/i);
  });
});

describe('valuate CMUP', () => {
  it('recalcule le coût moyen pondéré à chaque entrée', () => {
    // 50 @ 200 (=10000), +50 @ 300 (=15000) → 100 @ 250 ; on sort 60 → COGS 15000, reste 40 @ 250 = 10000
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 50, unitCostMinor: 200 },
      { type: 'IN', quantity: 50, unitCostMinor: 300 },
      { type: 'OUT', quantity: 60 },
    ];
    const r = valuate(mv, 'cmup');
    expect(r.remainingQty).toBe(40);
    expect(r.avgUnitCostMinor).toBe(250);
    expect(r.cogsMinor).toBe(60 * 250); // 15000
    expect(r.remainingValueMinor).toBe(40 * 250); // 10000
  });

  it('utilise CMUP par défaut', () => {
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 10, unitCostMinor: 100 },
      { type: 'IN', quantity: 10, unitCostMinor: 300 },
    ];
    const r = valuate(mv);
    expect(r.avgUnitCostMinor).toBe(200);
  });

  it('lève une erreur si stock insuffisant', () => {
    const mv: InventoryMovement[] = [
      { type: 'IN', quantity: 5, unitCostMinor: 100 },
      { type: 'OUT', quantity: 10 },
    ];
    expect(() => valuate(mv, 'cmup')).toThrow(/insuffisant/i);
  });
});
