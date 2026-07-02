import { z } from 'zod';

const invoiceSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  invoiceNumber: z.string().min(1),
  amount: z.number().positive(),
  currencyCode: z.string().min(2).max(3).default('USD'),
  status: z.enum(['pending', 'paid', 'overdue', 'cancelled']).default('pending'),
  dueDate: z.string().optional().nullable(),
  items: z.array(z.object({
    description: z.string().min(1),
    quantity: z.number().positive().default(1),
    unitPrice: z.number().positive(),
  })).optional().default([]),
  note: z.string().optional().nullable(),
});

const invoiceUpdateSchema = invoiceSchema.partial().extend({
  status: z.enum(['pending', 'paid', 'overdue', 'cancelled']).optional(),
  paidAt: z.string().optional().nullable(),
});

export default async function invoiceRoutes(app, _opts) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);
  app.addHook('preHandler', app.requireAccess);

  // GET / — Liste des factures
  app.get('/', async (req) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
    const offset = parseInt(req.query.offset || '0', 10);
    const status = req.query.status;
    let query = 'SELECT * FROM invoices WHERE agency_id = $1';
    const params = [req.agencyId];
    if (status) {
      query += ' AND status = $2';
      params.push(status);
    }
    query += ' ORDER BY created_at DESC LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
    params.push(limit, offset);
    const { rows } = await app.pg.query(query, params);
    return { success: true, data: rows.map(mapInvoice) };
  });

  // GET /stats — Statistiques des factures
  app.get('/stats', async (req) => {
    const { rows } = await app.pg.query(
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'paid')::int AS paid,
        COUNT(*) FILTER (WHERE status = 'overdue')::int AS overdue,
        COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS total_collected,
        COALESCE(SUM(amount) FILTER (WHERE status IN ('pending', 'overdue')), 0) AS total_outstanding
      FROM invoices WHERE agency_id = $1`,
      [req.agencyId]
    );
    return { success: true, data: rows[0] };
  });

  // GET /:id — Détail d'une facture avec ses lignes
  app.get('/:id', async (req, reply) => {
    const { rows } = await app.pg.query(
      'SELECT * FROM invoices WHERE id = $1 AND agency_id = $2 LIMIT 1',
      [req.params.id, req.agencyId]
    );
    if (rows.length === 0) return reply.status(404).send({ success: false, error: 'Facture introuvable' });
    const invoice = mapInvoice(rows[0]);
    const { rows: items } = await app.pg.query(
      'SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY created_at',
      [req.params.id]
    );
    invoice.items = items;
    return { success: true, data: invoice };
  });

  // POST / — Créer une facture (avec lignes en transaction)
  app.post('/', async (req, reply) => {
    const b = invoiceSchema.parse(req.body);
    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');

      const { rows } = await client.query(
        `INSERT INTO invoices (agency_id, customer_id, invoice_number, amount, currency_code, status, due_date, items, note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [
          req.agencyId, b.customerId || null, b.invoiceNumber, b.amount,
          b.currencyCode, b.status, b.dueDate || null,
          JSON.stringify(b.items), b.note || null, req.user.id,
        ]
      );
      const invoiceId = rows[0].id;

      // Insérer les lignes de facture
      for (const item of b.items) {
        const total = item.quantity * item.unitPrice;
        await client.query(
          `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total)
           VALUES ($1, $2, $3, $4, $5)`,
          [invoiceId, item.description, item.quantity, item.unitPrice, total]
        );
      }

      await client.query('COMMIT');
      return reply.status(201).send({ success: true, data: mapInvoice(rows[0]) });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  });

  // PUT /:id — Mettre à jour une facture
  app.put('/:id', async (req, reply) => {
    const b = invoiceUpdateSchema.parse(req.body);
    const fields = [];
    const values = [];
    let idx = 1;

    const fieldMap = {
      customerId: 'customer_id',
      invoiceNumber: 'invoice_number',
      amount: 'amount',
      currencyCode: 'currency_code',
      status: 'status',
      dueDate: 'due_date',
      paidAt: 'paid_at',
      note: 'note',
    };

    for (const [key, val] of Object.entries(b)) {
      if (val !== undefined && fieldMap[key]) {
        fields.push(`${fieldMap[key]} = $${idx}`);
        values.push(val === null ? null : val);
        idx++;
      }
    }
    if (fields.length === 0) return reply.status(400).send({ success: false, error: 'Aucun champ à mettre à jour' });

    // Si le statut passe à 'paid' sans paidAt explicite, on le renseigne
    if (b.status === 'paid' && b.paidAt === undefined) {
      fields.push(`paid_at = $${idx}`);
      values.push(new Date().toISOString());
      idx++;
    }

    values.push(req.params.id, req.agencyId);
    const { rows } = await app.pg.query(
      `UPDATE invoices SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${idx} AND agency_id = $${idx + 1} RETURNING *`,
      values
    );
    if (rows.length === 0) return reply.status(404).send({ success: false, error: 'Facture introuvable' });
    return { success: true, data: mapInvoice(rows[0]) };
  });

  // DELETE /:id — Supprimer une facture (cascade sur invoice_items)
  app.delete('/:id', async (req, reply) => {
    const { rowCount } = await app.pg.query(
      'DELETE FROM invoices WHERE id = $1 AND agency_id = $2',
      [req.params.id, req.agencyId]
    );
    if (rowCount === 0) return reply.status(404).send({ success: false, error: 'Facture introuvable' });
    return { success: true };
  });
}

function mapInvoice(r) {
  return {
    id: r.id,
    agencyId: r.agency_id,
    customerId: r.customer_id,
    invoiceNumber: r.invoice_number,
    amount: parseFloat(r.amount),
    currencyCode: r.currency_code,
    status: r.status,
    dueDate: r.due_date,
    items: r.items,
    note: r.note,
    createdBy: r.created_by,
    paidAt: r.paid_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}
