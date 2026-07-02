import { z } from 'zod';

const createSchema = z.object({
  type: z.enum(['info', 'warning', 'success', 'error', 'reminder']).default('info'),
  channel: z.enum(['in_app', 'email', 'sms', 'push']).default('in_app'),
  title: z.string().min(1),
  body: z.string().optional().nullable(),
  userId: z.string().uuid().optional().nullable(),
});

export default async function (app, _opts) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);
  app.addHook('preHandler', app.requireAccess);

  // GET / — Liste des notifications
  app.get('/', async (req) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
    const offset = parseInt(req.query.offset || '0', 10);
    const unreadOnly = req.query.unread === 'true';
    let query = 'SELECT * FROM notifications WHERE agency_id = $1';
    const params = [req.agencyId];
    if (unreadOnly) {
      query += ' AND read = false';
    }
    if (req.query.userId) {
      params.push(req.query.userId);
      query += ' AND (user_id = $' + params.length + ' OR user_id IS NULL)';
    }
    query += ' ORDER BY created_at DESC LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
    params.push(limit, offset);
    const { rows } = await app.pg.query(query, params);
    return { success: true, data: rows.map(mapNotification) };
  });

  // GET /unread-count — Nombre de notifications non lues
  app.get('/unread-count', async (req) => {
    const { rows } = await app.pg.query(
      'SELECT COUNT(*)::int AS count FROM notifications WHERE agency_id = $1 AND read = false',
      [req.agencyId]
    );
    return { success: true, data: { count: rows[0].count } };
  });

  // POST / — Créer une notification
  app.post('/', async (req, reply) => {
    const b = createSchema.parse(req.body);
    const { rows } = await app.pg.query(
      `INSERT INTO notifications (agency_id, user_id, type, channel, title, body)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [req.agencyId, b.userId || null, b.type, b.channel, b.title, b.body || null]
    );
    return reply.status(201).send({ success: true, data: mapNotification(rows[0]) });
  });

  // PUT /:id/read — Marquer comme lue
  app.put('/:id/read', async (req, reply) => {
    const { rows } = await app.pg.query(
      'UPDATE notifications SET read = true WHERE id = $1 AND agency_id = $2 RETURNING *',
      [req.params.id, req.agencyId]
    );
    if (rows.length === 0) return reply.status(404).send({ success: false, error: 'Not found' });
    return { success: true, data: mapNotification(rows[0]) };
  });

  // PUT /read-all — Marquer toutes comme lues
  app.put('/read-all', async (req) => {
    const { rows } = await app.pg.query(
      'UPDATE notifications SET read = true WHERE agency_id = $1 AND read = false RETURNING *',
      [req.agencyId]
    );
    return { success: true, data: rows.map(mapNotification) };
  });
}

function mapNotification(r) {
  return {
    id: r.id,
    agencyId: r.agency_id,
    userId: r.user_id,
    type: r.type,
    channel: r.channel,
    title: r.title,
    body: r.body,
    read: r.read,
    createdAt: r.created_at,
    sentAt: r.sent_at,
  };
}
