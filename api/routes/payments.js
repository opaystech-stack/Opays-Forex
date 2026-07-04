import { z } from 'zod';

const proofSchema = z.object({
  mode_paiement: z.enum(['bitcoin', 'lightning', 'usdt', 'mobile_money']),
  reference: z.string().max(100).nullable().optional(),
  recu_path: z.string().max(255),
  amount: z.number().positive().optional().nullable(),
  currency_code: z.string().length(3).default('USD'),
});

const reviewSchema = z.object({
  statut: z.enum(['en_attente', 'validee', 'rejetee']),
  note: z.string().max(500).optional().nullable(),
});

export default async function paymentRoutes(app) {
  // All payment routes require authentication
  app.addHook('preHandler', app.authenticate);

  // POST /proof - Submit a payment proof (Client side)
  app.post('/proof', async (request, reply) => {
    const body = proofSchema.parse(request.body);
    const { mode_paiement, reference, recu_path, amount, currency_code } = body;

    const { rows } = await app.pg.query(
      `INSERT INTO payment_proofs (user_id, mode_paiement, reference, recu_path, amount, currency_code, statut, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'en_attente', NOW())
       RETURNING *`,
      [request.user.id, mode_paiement, reference || null, recu_path, amount || null, currency_code]
    );

    // Create an audit log entry
    try {
      await app.pg.query(
        `INSERT INTO audit_logs (agency_id, user_id, action, entity_type, entity_id, new_values)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          request.user.agency_id || null,
          request.user.id,
          'submit_proof',
          'payment_proof',
          rows[0].id,
          JSON.stringify(rows[0]),
        ]
      );
    } catch (e) {
      request.log.warn('Failed to create audit log for proof submission:', e.message);
    }

    return reply.send({ success: true, data: rows[0] });
  });

  // GET /my-proofs - Retrieve payment history for the current user
  app.get('/my-proofs', async (request, reply) => {
    const { rows } = await app.pg.query(
      `SELECT * FROM payment_proofs 
       WHERE user_id = $1 
       ORDER BY submitted_at DESC`,
      [request.user.id]
    );
    return reply.send({ success: true, data: rows });
  });

  // GET /proofs - List all payment proofs (Superadmin only)
  app.get('/proofs', async (request, reply) => {
    if (request.user.role !== 'superadmin') {
      return reply.status(403).send({ success: false, error: 'Forbidden' });
    }

    const { rows } = await app.pg.query(
      `SELECT p.*, u.email as user_email, u.paid_access as user_paid_access 
       FROM payment_proofs p
       JOIN users u ON p.user_id = u.id
       ORDER BY p.submitted_at DESC`
    );
    return reply.send({ success: true, data: rows });
  });

  // PUT /proofs/:id - Review and validate/reject a proof (Superadmin only)
  app.put('/proofs/:id', async (request, reply) => {
    if (request.user.role !== 'superadmin') {
      return reply.status(403).send({ success: false, error: 'Forbidden' });
    }

    const { id } = request.params;
    const { statut, note } = reviewSchema.parse(request.body);

    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');

      // Fetch the proof
      const proofRes = await client.query('SELECT * FROM payment_proofs WHERE id = $1', [id]);
      if (proofRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return reply.status(404).send({ success: false, error: 'Payment proof not found' });
      }
      const proof = proofRes.rows[0];

      // Update the proof status
      const updatedProofRes = await client.query(
        `UPDATE payment_proofs 
         SET statut = $1, note = $2, reviewed_at = NOW(), reviewed_by = $3 
         WHERE id = $4
         RETURNING *`,
        [statut, note || null, request.user.id, id]
      );
      const updatedProof = updatedProofRes.rows[0];

      // If status is 'validee', update the user access
      if (statut === 'validee') {
        const amount = Number(proof.amount || 0);
        // Determine billing duration based on amount (yearly if >= 100, monthly otherwise)
        const durationDays = amount >= 100 ? 365 : 30;
        const paidAccessUntil = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

        await client.query(
          `UPDATE users 
           SET paid_access = true, paid_access_until = $1 
           WHERE id = $2`,
          [paidAccessUntil, proof.user_id]
        );
      } else if (statut === 'rejetee') {
        // If rejected, disable paid access unless they have another valid proof
        // (For safety, we reset or let it expire naturally. Here we reset for instant effect)
        await client.query(
          `UPDATE users 
           SET paid_access = false, paid_access_until = null 
           WHERE id = $2`,
          [proof.user_id]
        );
      }

      // Create audit log
      await client.query(
        `INSERT INTO audit_logs (agency_id, user_id, action, entity_type, entity_id, new_values)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          request.user.agency_id || null,
          request.user.id,
          'review_proof',
          'payment_proof',
          id,
          JSON.stringify(updatedProof),
        ]
      );

      await client.query('COMMIT');
      return reply.send({ success: true, data: updatedProof });
    } catch (err) {
      await client.query('ROLLBACK');
      request.log.error('Error during proof review transaction:', err.message);
      return reply.status(500).send({ success: false, error: err.message });
    } finally {
      client.release();
    }
  });

  // PUT /users/:userId/access - Toggle user access manually (Superadmin only)
  app.put('/users/:userId/access', async (request, reply) => {
    if (request.user.role !== 'superadmin') {
      return reply.status(403).send({ success: false, error: 'Forbidden' });
    }
    const { userId } = request.params;
    const { paid_access } = z.object({ paid_access: z.boolean() }).parse(request.body);

    const paidAccessUntil = paid_access ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : null;

    const { rows } = await app.pg.query(
      `UPDATE users 
       SET paid_access = $1, paid_access_until = $2 
       WHERE id = $3
       RETURNING id, email, paid_access`,
      [paid_access, paidAccessUntil, userId]
    );

    if (rows.length === 0) {
      return reply.status(404).send({ success: false, error: 'User not found' });
    }

    // Create audit log
    try {
      await app.pg.query(
        `INSERT INTO audit_logs (agency_id, user_id, action, entity_type, entity_id, new_values)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          request.user.agency_id || null,
          request.user.id,
          'toggle_access',
          'user',
          userId,
          JSON.stringify(rows[0]),
        ]
      );
    } catch (e) {
      request.log.warn('Failed to create audit log for access toggle:', e.message);
    }

    return reply.send({ success: true, data: rows[0] });
  });

  // GET /plans - Retrieve all pricing plans
  app.get('/plans', async (request, reply) => {
    const { rows } = await app.pg.query(
      'SELECT * FROM pricing_plans ORDER BY price_monthly ASC'
    );
    return reply.send({ success: true, data: rows });
  });

  // PUT /plans/:id - Update plan pricing (Superadmin only)
  app.put('/plans/:id', async (request, reply) => {
    if (request.user.role !== 'superadmin') {
      return reply.status(403).send({ success: false, error: 'Forbidden' });
    }

    const { id } = request.params;
    const planUpdateSchema = z.object({
      price_monthly: z.number().nonnegative(),
      price_yearly: z.number().nonnegative(),
      promo_price_monthly: z.number().nonnegative().nullable().optional(),
      promo_price_yearly: z.number().nonnegative().nullable().optional(),
    });

    const { price_monthly, price_yearly, promo_price_monthly, promo_price_yearly } = planUpdateSchema.parse(request.body);

    const { rows } = await app.pg.query(
      `UPDATE pricing_plans 
       SET price_monthly = $1, price_yearly = $2, promo_price_monthly = $3, promo_price_yearly = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [
        price_monthly,
        price_yearly,
        promo_price_monthly === undefined ? null : promo_price_monthly,
        promo_price_yearly === undefined ? null : promo_price_yearly,
        id
      ]
    );

    if (rows.length === 0) {
      return reply.status(404).send({ success: false, error: 'Pricing plan not found' });
    }

    // Create audit log
    try {
      await app.pg.query(
        `INSERT INTO audit_logs (agency_id, user_id, action, entity_type, entity_id, new_values)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          request.user.agency_id || null,
          request.user.id,
          'update_pricing_plan',
          'pricing_plan',
          id,
          JSON.stringify(rows[0]),
        ]
      );
    } catch (e) {
      request.log.warn('Failed to create audit log for pricing plan update:', e.message);
    }

    return reply.send({ success: true, data: rows[0] });
  });
}
