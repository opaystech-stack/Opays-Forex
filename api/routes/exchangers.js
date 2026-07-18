import { z } from 'zod';

const schema = z.object({
  name: z.string().min(1),
  currencyPair: z.string().optional(),
  address: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  active: z.boolean().default(true),
  phone: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
});

export const SEARCH_SQL = `
  SELECT
    id, agency_id, name, currency_pair, address, lat, lng, active, phone, rating,
    (
      6371 * acos(
        least(1, greatest(-1,
          sin(radians($1)) * sin(radians(lat)) +
          cos(radians($1)) * cos(radians(lat)) * cos(radians(lng - $2))
        ))
      )
    ) AS distance_km
  FROM exchangers
  WHERE agency_id = $4 AND active = TRUE
    AND (
      6371 * acos(
        least(1, greatest(-1,
          sin(radians($1)) * sin(radians(lat)) +
          cos(radians($1)) * cos(radians(lat)) * cos(radians(lng - $2))
        ))
      )
    ) <= $3
  ORDER BY distance_km ASC
`;

function mapRow(r) {
  return {
    id: r.id,
    agencyId: r.agency_id,
    name: r.name,
    currencyPair: r.currency_pair,
    address: r.address,
    lat: Number(r.lat),
    lng: Number(r.lng),
    active: r.active,
    phone: r.phone,
    rating: r.rating != null ? Number(r.rating) : null,
    distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
    createdAt: r.created_at,
  };
}

export default async function (app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);
  app.addHook('preHandler', app.requireAccess);

  // Création d'un changeur (Forex / Mobile Money).
  app.post('/', async (req, reply) => {
    const b = schema.parse(req.body);
    const { rows } = await app.pg.query(
      `INSERT INTO exchangers (agency_id, name, currency_pair, address, lat, lng, active, phone, rating)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.agencyId, b.name, b.currencyPair || null, b.address || null, b.lat, b.lng, b.active, b.phone || null, b.rating ?? null]
    );
    return reply.status(201).send({ success: true, data: mapRow(rows[0]) });
  });

  // Recherche de changeurs dans un rayon (km) autour d'un point.
  // Point d'entrée du Hub Central pour lancer une intention de recherche de changeur.
  app.get('/search', async (req, reply) => {
    const { lat, lng, radius_km } = req.query;
    const la = Number(lat);
    const lo = Number(lng);
    const radius = Number(radius_km || 5);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) {
      return reply.status(400).send({ success: false, error: 'lat/lng requis et numériques.' });
    }
    if (!Number.isFinite(radius) || radius <= 0 || radius > 500) {
      return reply.status(400).send({ success: false, error: 'radius_km doit être entre 0 et 500.' });
    }
    const { rows } = await app.pg.query(SEARCH_SQL, [la, lo, radius, req.agencyId]);
    return { success: true, center: { lat: la, lng: lo, radiusKm: radius }, count: rows.length, data: rows.map(mapRow) };
  });

  // Liste (agence courante).
  app.get('/', async (req) => {
    const { rows } = await app.pg.query(
      'SELECT * FROM exchangers WHERE agency_id = $1 ORDER BY name',
      [req.agencyId]
    );
    return { success: true, data: rows.map(mapRow) };
  });
}
