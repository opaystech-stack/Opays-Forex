import { describe, it, expect } from 'vitest';
import { haversineKm, withinRadius, EARTH_RADIUS_KM } from './geo.js';

describe('geo (haversine / rayon)', () => {
  it('distance Paris->Lyon ~392 km', () => {
    const d = haversineKm({ lat: 48.8566, lng: 2.3522 }, { lat: 45.7640, lng: 4.8357 });
    expect(d).toBeGreaterThan(380);
    expect(d).toBeLessThan(410);
  });

  it('distance nulle pour un même point', () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 0 })).toBe(0);
  });

  it('withinRadius filtre et trie par distance croissante', () => {
    const center = { lat: 0.0, lng: 0.0 };
    const pts = [
      { id: 'a', lat: 0.0, lng: 1.0 },   // ~111 km
      { id: 'b', lat: 0.0, lng: 0.5 },   // ~55 km
      { id: 'c', lat: 5.0, lng: 0.0 },   // ~555 km (hors rayon 100)
    ];
    const res = withinRadius(pts, center, 200);
    expect(res.map((r) => r.id)).toEqual(['b', 'a']);
    expect(res[0].distanceKm).toBeLessThan(res[1].distanceKm);
    // distance calculée présente
    expect(typeof res[0].distanceKm).toBe('number');
  });

  it('withinRadius rejette un centre ou rayon invalide', () => {
    expect(() => withinRadius([], { lat: 'x' }, 10)).toThrow();
    expect(() => withinRadius([], { lat: 0, lng: 0 }, -1)).toThrow();
  });

  it('rayon terrestre cohérent', () => {
    expect(EARTH_RADIUS_KM).toBe(6371);
  });
});
