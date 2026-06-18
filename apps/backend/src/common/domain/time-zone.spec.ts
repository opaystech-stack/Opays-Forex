import { endOfBusinessDayUtc, startOfBusinessDayUtc } from './time-zone';

describe('startOfBusinessDayUtc / endOfBusinessDayUtc', () => {
  it('calcule les bornes pour un fuseau à offset nul (Africa/Abidjan, +0)', () => {
    const now = new Date('2025-06-15T10:00:00.000Z');
    expect(startOfBusinessDayUtc(now, 0).toISOString()).toBe('2025-06-15T00:00:00.000Z');
    expect(endOfBusinessDayUtc(now, 0).toISOString()).toBe('2025-06-15T23:59:59.999Z');
  });

  it('décale correctement pour un fuseau +60 (Africa/Lagos) près de minuit', () => {
    // 23:30Z = 00:30 heure locale (jour suivant) → le jour commercial local a démarré à 23:00Z.
    const now = new Date('2025-06-15T23:30:00.000Z');
    expect(startOfBusinessDayUtc(now, 60).toISOString()).toBe('2025-06-15T23:00:00.000Z');
    expect(endOfBusinessDayUtc(now, 60).toISOString()).toBe('2025-06-16T22:59:59.999Z');
  });

  it('gère un offset négatif', () => {
    // offset -120 min ; 01:00Z = 23:00 heure locale (jour précédent).
    const now = new Date('2025-06-15T01:00:00.000Z');
    expect(startOfBusinessDayUtc(now, -120).toISOString()).toBe('2025-06-14T02:00:00.000Z');
  });

  it('borne start <= now <= end', () => {
    const now = new Date('2025-06-15T13:37:00.000Z');
    const start = startOfBusinessDayUtc(now, 180);
    const end = endOfBusinessDayUtc(now, 180);
    expect(start.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(end.getTime()).toBeGreaterThanOrEqual(now.getTime());
  });

  it('rejette un offset invalide', () => {
    expect(() => startOfBusinessDayUtc(new Date(), 10.5)).toThrow();
    expect(() => startOfBusinessDayUtc(new Date(), 999)).toThrow();
  });
});
