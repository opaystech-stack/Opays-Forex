import { z } from 'zod';

const schema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radius_km: z.number().min(0.1).max(500).default(5),
  currency_pair: z.string().optional(),
  agencyId: z.string().uuid().optional(), // si omis, utilise le contexte agence du JWT
});

// Hub Central — point d'entrée pour lancer une intention de recherche de
// changeur (Forex) dans un rayon donné. Le Hub Central appelle cet endpoint
// après avoir résolu l'intention via le routeur sémantique (function calling).
export default async function hubRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);

  app.post('/find-exchanger', async (req, reply) => {
    const b = schema.parse(req.body);
    const agencyId = b.agencyId || req.agencyId;
    if (!agencyId) {
      return reply.status(400).send({ success: false, error: 'agencyId requis (contexte ou corps).' });
    }
    const { rows } = await app.pg.query(
      `SELECT
         id, agency_id, name, currency_pair, address, lat, lng, active, phone, rating,
         (6371 * acos(least(1, greatest(-1,
           sin(radians($1)) * sin(radians(lat)) +
           cos(radians($1)) * cos(radians(lat)) * cos(radians(lng - $2)))))) AS distance_km
       FROM exchangers
       WHERE agency_id = $4 AND active = TRUE
         AND (6371 * acos(least(1, greatest(-1,
           sin(radians($1)) * sin(radians(lat)) +
           cos(radians($1)) * cos(radians(lat)) * cos(radians(lng - $2)))))) <= $3
       ORDER BY distance_km ASC`,
      [b.lat, b.lng, b.radius_km, agencyId]
    );
    const data = rows.map((r) => ({
      id: r.id, name: r.name, currencyPair: r.currency_pair, address: r.address,
      lat: Number(r.lat), lng: Number(r.lng), phone: r.phone, rating: r.rating != null ? Number(r.rating) : null,
      distanceKm: Number(r.distance_km),
    }));
    return reply.send({
      success: true,
      intent: 'find_exchanger_nearby',
      center: { lat: b.lat, lng: b.lng, radiusKm: b.radius_km },
      currencyPair: b.currency_pair || null,
      count: data.length,
      data,
    });
  });
}
