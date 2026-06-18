import { Money, formatMoney, minorUnitDigits } from './money';

describe('Money', () => {
  it('crée un montant entier et le lit', () => {
    const m = Money.of(2500, 'USD');
    expect(m.amountMinor).toBe(2500);
    expect(m.currency).toBe('USD');
  });

  it('refuse un montant non entier', () => {
    expect(() => Money.of(25.5, 'USD')).toThrow();
  });

  it('refuse une devise non supportée', () => {
    expect(() => Money.of(100, 'EUR' as any)).toThrow();
  });

  it('additionne et soustrait dans la même devise', () => {
    expect(Money.of(100, 'USD').add(Money.of(50, 'USD')).amountMinor).toBe(150);
    expect(Money.of(100, 'USD').subtract(Money.of(30, 'USD')).amountMinor).toBe(70);
  });

  it('rejette les opérations entre devises différentes', () => {
    expect(() => Money.of(100, 'USD').add(Money.of(50, 'CDF'))).toThrow(/devise/i);
    expect(() => Money.of(100, 'USD').subtract(Money.of(50, 'CDF'))).toThrow(/devise/i);
  });

  it('multiplie par une quantité entière', () => {
    expect(Money.of(2500, 'USD').multiply(3).amountMinor).toBe(7500);
    expect(() => Money.of(2500, 'USD').multiply(1.5)).toThrow();
  });

  it('clampZero ramène les négatifs à zéro', () => {
    expect(Money.of(-10, 'USD').clampZero().amountMinor).toBe(0);
    expect(Money.of(10, 'USD').clampZero().amountMinor).toBe(10);
  });

  it('compare par valeur et devise', () => {
    expect(Money.of(100, 'USD').equals(Money.of(100, 'USD'))).toBe(true);
    expect(Money.of(100, 'USD').equals(Money.of(100, 'CDF'))).toBe(false);
  });

  it('supporte les nouvelles devises cibles', () => {
    for (const c of ['XOF', 'XAF', 'NGN', 'GHS'] as const) {
      expect(Money.of(1000, c).currency).toBe(c);
    }
  });

  it('expose les digits de l\'unité mineure par devise', () => {
    expect(minorUnitDigits('XOF')).toBe(0);
    expect(minorUnitDigits('XAF')).toBe(0);
    expect(minorUnitDigits('USD')).toBe(2);
    expect(minorUnitDigits('CDF')).toBe(2);
    expect(minorUnitDigits('NGN')).toBe(2);
    expect(minorUnitDigits('GHS')).toBe(2);
  });

  it('formate en tenant compte des décimales de la devise', () => {
    expect(formatMoney(2500, 'USD')).toBe('25.00 USD');
    expect(formatMoney(170000, 'XOF')).toBe('170000 XOF');
    expect(formatMoney(170000, 'XAF')).toBe('170000 XAF');
    expect(formatMoney(12345, 'NGN')).toBe('123.45 NGN');
  });
});
