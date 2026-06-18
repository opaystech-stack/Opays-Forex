import { getCountry, listCountries, vatAmountMinor } from './countries';

describe('countries registry', () => {
  it('liste les 6 pays cibles', () => {
    const codes = listCountries()
      .map((c) => c.code)
      .sort();
    expect(codes).toEqual(['CD', 'CI', 'CM', 'GH', 'NG', 'SN']);
  });

  it('renvoie le profil par code (insensible à la casse)', () => {
    const cm = getCountry('cm');
    expect(cm.defaultCurrency).toBe('XAF');
    expect(cm.defaultLocale).toBe('fr');
    expect(cm.timezone).toBe('Africa/Douala');
    expect(cm.vatRatePercent).toBe(19.25);
  });

  it('mappe correctement devise et locale', () => {
    expect(getCountry('CD').defaultCurrency).toBe('CDF');
    expect(getCountry('CI').defaultCurrency).toBe('XOF');
    expect(getCountry('SN').defaultCurrency).toBe('XOF');
    expect(getCountry('NG').defaultLocale).toBe('en');
    expect(getCountry('GH').defaultLocale).toBe('en');
  });

  it('lève sur pays inconnu', () => {
    expect(() => getCountry('FR')).toThrow();
  });
});

describe('vatAmountMinor', () => {
  it('calcule une TVA entière (taux entier)', () => {
    // 100000 × 18% = 18000
    expect(vatAmountMinor(100000, 18)).toBe(18000);
    // 100000 × 16% = 16000
    expect(vatAmountMinor(100000, 16)).toBe(16000);
  });

  it('gère les taux fractionnaires avec arrondi demi-supérieur', () => {
    // 100000 × 19.25% = 19250
    expect(vatAmountMinor(100000, 19.25)).toBe(19250);
    // 100000 × 7.5% = 7500
    expect(vatAmountMinor(100000, 7.5)).toBe(7500);
    // 1234 × 19.25% = 237.545 → 238 (demi-supérieur)
    expect(vatAmountMinor(1234, 19.25)).toBe(238);
  });

  it('rejette des entrées invalides', () => {
    expect(() => vatAmountMinor(-1, 18)).toThrow();
    expect(() => vatAmountMinor(10.5, 18)).toThrow();
    expect(() => vatAmountMinor(1000, -5)).toThrow();
  });
});
