import {
  creditReminder,
  creditTone,
  dailySummary,
  formatMoney,
  lowStockAlert,
  paymentReceived,
  saleNotification,
} from './templates';

describe('templates WhatsApp', () => {
  it('formate la monnaie en unités décimales', () => {
    expect(formatMoney(7500, 'USD')).toBe('75.00 USD');
    expect(formatMoney(0, 'CDF')).toBe('0.00 CDF');
  });

  it('notification de vente avec client et stock', () => {
    const msg = saleNotification({
      totalMinor: 7500,
      currency: 'USD',
      customerName: 'Marie',
      remainingQty: 12,
    });
    expect(msg).toContain('75.00 USD');
    expect(msg).toContain('Marie');
    expect(msg).toContain('Stock restant : 12');
  });

  it('alerte stock faible', () => {
    expect(lowStockAlert({ productName: 'Chaussures noires', remaining: 3, threshold: 10 })).toContain(
      'Chaussures noires',
    );
  });

  it('paiement reçu indique le solde restant', () => {
    const msg = paymentReceived({
      amountMinor: 5000,
      currency: 'USD',
      customerName: 'Jean',
      balanceMinor: 2500,
    });
    expect(msg).toContain('50.00 USD');
    expect(msg).toContain('Solde restant : 25.00 USD');
  });

  describe('relance de crédit (tonalité progressive)', () => {
    it('poli si retard ≤ 7 jours', () => {
      expect(creditTone(3)).toBe('poli');
      expect(creditReminder({ customerName: 'Okemba', amountMinor: 12000, currency: 'USD', daysOverdue: 3 })).toMatch(
        /rappel|confiance/i,
      );
    });

    it('ferme si retard > 7 jours', () => {
      expect(creditTone(15)).toBe('ferme');
      expect(creditReminder({ customerName: 'Okemba', amountMinor: 12000, currency: 'USD', daysOverdue: 15 })).toMatch(
        /retard de 15 jours/i,
      );
    });
  });

  it('résumé journalier agrège par magasin', () => {
    const msg = dailySummary({
      date: '2025-06-15',
      currency: 'USD',
      perStore: [
        { name: 'Kindu', totalMinor: 62000 },
        { name: 'Butembo', totalMinor: 45000 },
      ],
      topProduct: 'Perles bleues',
    });
    expect(msg).toContain('Kindu : 620.00 USD');
    expect(msg).toContain('Butembo : 450.00 USD');
    expect(msg).toContain('Total : 1070.00 USD');
    expect(msg).toContain('Perles bleues');
  });
});
