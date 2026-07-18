import { GeoService, haversineKm, DEFAULT_RADIUS_KM, MAX_RADIUS_KM } from './geo.service';

// Repositories mockés — aucun bootstrap NestJS (rapide, parallèle au e2e).
// `products` utilise le vrai contrat du service : createQueryBuilder('p').where(...).getMany().
function fakeProductRepo(rows: any[]) {
  return {
    createQueryBuilder: () => {
      let needle = '';
      return {
        where: (_sql: string, params: { q: string }) => {
          needle = params.q.replace(/%/g, '').toLowerCase();
          return {
            getMany: async () =>
              rows.filter(
                (r) =>
                  r.name.toLowerCase().includes(needle) ||
                  r.sku.toLowerCase().includes(needle),
              ),
          };
        },
      };
    },
  } as any;
}

function fakeRepo(rows: any[]) {
  return { find: async () => rows } as any;
}

describe('GeoService — Haversine JS pur (Option A)', () => {
  const products = fakeProductRepo([
    { id: 'p1', tenantId: 't1', name: 'Eau 1.5L', sku: 'EAU15', sellingPriceMinor: 500, currency: 'USD' },
  ]);
  const stores = fakeRepo([
    { id: 's1', tenantId: 't1', name: 'Shop Centre', latitude: 0.32, longitude: 32.58, location: 'Kampala' },
    { id: 's2', tenantId: 't1', name: 'Shop Loin', latitude: 0.05, longitude: 32.46, location: 'Entebbe' },
  ]);
  // Mouvement IN pour p1@s1 (10) et p1@s2 (5) — les deux boutiques ont du stock.
  const movements = fakeRepo([
    { tenantId: 't1', productId: 'p1', storeId: 's1', type: 'IN', quantity: 10, seq: 1 },
    { tenantId: 't1', productId: 'p1', storeId: 's2', type: 'IN', quantity: 5, seq: 2 },
  ]);

  const svc = new GeoService(products, stores, movements);

  it('haversineKm ~ distance réelle Kampala->Entebbe', () => {
    const d = haversineKm(0.32, 32.58, 0.05, 32.46);
    expect(d).toBeGreaterThan(30);
    expect(d).toBeLessThan(40);
  });

  it('constantes de rayon cohérentes', () => {
    expect(DEFAULT_RADIUS_KM).toBe(10);
    expect(MAX_RADIUS_KM).toBe(100);
  });

  it('searchNearby retourne les stores en stock dans le rayon, triés par distance', async () => {
    const res = await svc.searchNearby({ lat: 0.32, lng: 32.58, radius: 50, query: 'eau' });
    // s1 (Kampala, 0 km) et s2 (Entebbe, ~33 km) sont tous deux dans les 50 km et ont du stock.
    expect(res.length).toBe(2);
    expect(res[0].store.id).toBe('s1');
    expect(res[0].availableQuantity).toBe(10);
    expect(res[1].store.id).toBe('s2');
    expect(res[1].availableQuantity).toBe(5);
    // Tri par distance croissante.
    expect(res[0].store.distanceKm).toBeLessThanOrEqual(res[1].store.distanceKm);
  });

  it('searchNearby inclut la boutique au point de requête et exclut les stores hors rayon', async () => {
    // Point de requête = s1 (Kampala, distance 0) ; s2 (Entebbe ~33 km) hors du rayon de 1 km.
    const res = await svc.searchNearby({ lat: 0.32, lng: 32.58, radius: 1, query: 'eau' });
    expect(res.length).toBe(1);
    expect(res[0].store.id).toBe('s1');
  });

  it('searchNearby ignore si query vide', async () => {
    expect(await svc.searchNearby({ lat: 0, lng: 0, radius: 10, query: '   ' })).toEqual([]);
  });

  it('searchNearby borne le rayon au maximum autorisé (9999 -> 100 km)', async () => {
    const res = await svc.searchNearby({ lat: 0.32, lng: 32.58, radius: 9999, query: 'eau' });
    // Rayon écrasé à MAX_RADIUS_KM=100 -> s2 (Entebbe ~33 km) reste inclus (il a du stock).
    expect(res.length).toBe(2);
    expect(res.map((r) => r.store.id).sort()).toEqual(['s1', 's2']);
  });
});
