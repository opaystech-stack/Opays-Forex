import { CONFLICT_POLICY, strategyFor } from './policy';

describe('CONFLICT_POLICY', () => {
  it('conserve les deux pour ventes, mouvements de stock et dépenses', () => {
    expect(strategyFor('sale')).toBe('keep-both');
    expect(strategyFor('stock_movement')).toBe('keep-both');
    expect(strategyFor('expense')).toBe('keep-both');
  });

  it('fusionne pour produits et clients', () => {
    expect(strategyFor('product')).toBe('merge');
    expect(strategyFor('customer')).toBe('merge');
  });

  it('couvre les 5 entités synchronisables', () => {
    expect(Object.keys(CONFLICT_POLICY).sort()).toEqual(
      ['customer', 'expense', 'product', 'sale', 'stock_movement'].sort(),
    );
  });
});
