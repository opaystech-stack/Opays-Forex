import { applyPayment, balanceMinor, creditStatus, isOverdue } from './credit-math';

describe('credit-math', () => {
  describe('creditStatus', () => {
    it('OPEN quand rien n\'est payé', () => {
      expect(creditStatus(10000, 0)).toBe('OPEN');
    });
    it('PARTIAL quand partiellement payé', () => {
      expect(creditStatus(10000, 4000)).toBe('PARTIAL');
    });
    it('PAID quand totalement payé', () => {
      expect(creditStatus(10000, 10000)).toBe('PAID');
    });
  });

  describe('balanceMinor', () => {
    it('calcule le solde restant', () => {
      expect(balanceMinor(10000, 3000)).toBe(7000);
    });
  });

  describe('applyPayment', () => {
    it('enregistre un paiement partiel', () => {
      const out = applyPayment(10000, 0, 4000);
      expect(out.paidMinor).toBe(4000);
      expect(out.status).toBe('PARTIAL');
    });

    it('solde complètement le crédit', () => {
      const out = applyPayment(10000, 4000, 6000);
      expect(out.paidMinor).toBe(10000);
      expect(out.status).toBe('PAID');
    });

    it('refuse un sur-paiement', () => {
      expect(() => applyPayment(10000, 8000, 3000)).toThrow(/sur-paiement/i);
    });

    it('refuse un montant nul ou négatif', () => {
      expect(() => applyPayment(10000, 0, 0)).toThrow();
      expect(() => applyPayment(10000, 0, -100)).toThrow();
    });
  });

  describe('isOverdue', () => {
    const now = new Date('2025-06-15T00:00:00Z');
    it('en retard si échéance dépassée et non soldé', () => {
      expect(isOverdue('PARTIAL', new Date('2025-06-01T00:00:00Z'), now)).toBe(true);
    });
    it('pas en retard si soldé', () => {
      expect(isOverdue('PAID', new Date('2025-06-01T00:00:00Z'), now)).toBe(false);
    });
    it('pas en retard si échéance future', () => {
      expect(isOverdue('OPEN', new Date('2025-07-01T00:00:00Z'), now)).toBe(false);
    });
  });
});
