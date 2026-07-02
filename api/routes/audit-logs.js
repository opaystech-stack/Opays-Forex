import { z } from 'zod';

export default async function (app, _opts) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);
  app.addHook('preHandler', app.requireAccess);

  // GET / — Liste des logs d'audit (avec pagination et filtres)
  app.get('/', async (req) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
    const offset = parseInt(req.query.offset || '0', 10);
    const params = [req.agencyId];
    let whereClause = 'WHERE agency_id = $1';

    if (req.query.action) {
      params.push(req.query.action);
      whereClause += ' AND action = $' + params.length;
    }
    if (req.query.entityType) {
      params.push(req.query.entityType);
      whereClause += ' AND entity_type = $' + params.length;
    }
    if (req.query.userId) {
      params.push(req.query.userId);
      whereClause += ' AND user_id = $' + params.length;
    }
    if (req.query.dateFrom) {
      params.push(req.query.dateFrom);
      whereClause += ' AND created_at >= $' + params.length;
    }
    if (req.query.dateTo) {
      params.push(req.query.dateTo);
      whereClause += ' AND created_at <= $' + params.length;
    }

    params.push(limit, offset);
    const { rows } = await app.pg.query(
      `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    // Total count pour la pagination
    const countParams = params.slice(0, -2);
    const { rows: countRows } = await app.pg.query(
      `SELECT COUNT(*)::int AS total FROM audit_logs ${whereClause}`,
      countParams
    );

    return {
      success: true,
      data: rows.map(mapAuditLog),
      total: countRows[0].total,
      limit,
      offset,
    };
  });

  // POST / — Créer une entrée d'audit (interne, peut être appelé par d'autres routes)
  app.post('/', async (req, reply) => {
    const b = z.object({
      action: z.string().min(1),
      entityType: z.string().min(1),
      entityId: z.string().optional().nullable(),
      oldValues: z.any().optional(),
      newValues: z.any().optional(),
    }).parse(req.body);

    const { rows } = await app.pg.query(
      `INSERT INTO audit_logs (agency_id, user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        req.agencyId,
        req.user.id,
        b.action,
        b.entityType,
        b.entityId || null,
        b.oldValues ? JSON.stringify(b.oldValues) : null,
        b.newValues ? JSON.stringify(b.newValues) : null,
        req.ip,
      ]
    );
    return reply.status(201).send({ success: true, data: mapAuditLog(rows[0]) });
  });
}

function mapAuditLog(r) {
  return {
    id: r.id,
    agencyId: r.agency_id,
    userId: r.user_id,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    oldValues: r.old_values,
    newValues: r.new_values,
    ipAddress: r.ip_address,
    createdAt: r.created_at,
  };
}
