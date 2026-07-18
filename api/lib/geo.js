// Géolocalisation — fonctions pures (testables sans DB).
// Rayon terrestre moyen en km.
export const EARTH_RADIUS_KM = 6371;

const toRad = (deg) => (deg * Math.PI) / 180;

// Distance haversine entre deux points (km). Pure, sans dépendance.
export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Filtre une liste de points (avec lat/lng) par rayon autour d'un centre.
// Retourne les points triés par distance croissante, enrichis de `distanceKm`.
export function withinRadius(points, center, radiusKm) {
  if (typeof center.lat !== 'number' || typeof center.lng !== 'number') {
    throw new Error('Centre invalide (lat/lng requis)');
  }
  if (typeof radiusKm !== 'number' || radiusKm <= 0) {
    throw new Error('Rayon invalide (nombre > 0 requis)');
  }
  return points
    .map((p) => ({ ...p, distanceKm: haversineKm(center, p) }))
    .filter((p) => p.distanceKm <= radiusKm)
    .sort((x, y) => x.distanceKm - y.distanceKm);
}
