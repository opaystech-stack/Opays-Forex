export default async function(app, _opts) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);
  app.get('/', async (req) => {
    if (req.user.role !== 'superadmin') return { success: false, error: 'Forbidden' };
    const { rows } = await app.pg.query('SELECT * FROM agencies ORDER BY created_at DESC');
    return { success: true, data: rows.map(r => ({ id: r.id, name: r.name, slug: r.slug, email: r.email, phone: r.phone, isActive: r.is_active, createdAt: r.created_at })) };
  });
  app.get('/mine', async (req) => {
    if (!req.user.agency_id) return { success: false, error: 'No agency' };
    const { rows } = await app.pg.query('SELECT * FROM agencies WHERE id = $1 LIMIT 1', [req.user.agency_id]);
    const r = rows[0];
    // On expose owner_id et un `state` (derive de is_active) car le client en a
    // besoin pour deriver le role Proprietaire_Agence et l'etat de l'agence
    // (AgencyGate / permissions). Sans owner_id ni state, le menu et les droits
    // restaient vides en mode API.
    return {
      success: true,
      data: r
        ? {
            id: r.id,
            name: r.name,
            slug: r.slug,
            owner_id: r.owner_id,
            state: r.is_active === false ? 'suspendue' : 'active',
            currencyCode: r.currency_code,
            settings: r.settings,
          }
        : null,
    };
  });
  app.get('/my-list', async (req) => {
    const { rows } = await app.pg.query(
      `SELECT DISTINCT a.* FROM agencies a
       LEFT JOIN users u ON u.agency_id = a.id
       WHERE a.id = $1 OR a.owner_id = $1 OR u.id = $1
       ORDER BY a.created_at DESC`,
      [req.user.id]
    );
    return { success: true, data: rows.map(r => ({ id: r.id, name: r.name, slug: r.slug, isActive: r.is_active, createdAt: r.created_at })) };
  });
  app.put('/mine', async (req, reply) => {
    const b = req.body;
    const { rows } = await app.pg.query('UPDATE agencies SET name = COALESCE($2, name), phone = COALESCE($3, phone), address = COALESCE($4, address), settings = COALESCE($5, settings), updated_at = NOW() WHERE id = $1 RETURNING *', [req.user.agency_id, b.name || null, b.phone || null, b.address || null, b.settings ? JSON.stringify(b.settings) : null]);
    return { success: true, data: rows[0] };
  });

  // DELETE /agencies/:id — supprimer une agence (propriétaire ou superadmin)
  app.delete('/:id', async (req, reply) => {
    const { id } = req.params;
    // Vérifier que l'utilisateur est propriétaire de l'agence ou superadmin
    const { rows: check } = await app.pg.query('SELECT owner_id FROM agencies WHERE id = $1 LIMIT 1', [id]);
    if (!check.length) return reply.code(404).send({ success: false, error: 'Agence introuvable' });
    if (check[0].owner_id !== req.user.id && req.user.role !== 'superadmin') {
      return reply.code(403).send({ success: false, error: 'Non autorisé' });
    }
    // Supprimer les données liées à l'agence
    await app.pg.query('DELETE FROM wallets WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM transactions WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM expenses WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM loans WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM debts WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM customers WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM agency_members WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM agency_invitations WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM module_states WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM module_entitlements WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM transfer_methods WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM subscription_providers WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM transfers WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM subscriptions WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM flight_bookings WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM remote_orders WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM order_links WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM invoices WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM notifications WHERE agency_id = $1', [id]);
    await app.pg.query('DELETE FROM audit_logs WHERE agency_id = $1', [id]);
    // Supprimer l'agence elle-même
    await app.pg.query('DELETE FROM agencies WHERE id = $1', [id]);
    return { success: true };
  });

  // GET /platform-stats — statistiques de toute la plateforme (superadmin uniquement)
  app.get('/platform-stats', async (req, reply) => {
    if (req.user.role !== 'superadmin') return reply.code(403).send({ success: false, error: 'Forbidden' });
    const [agenciesCount, usersCount, walletsCount, transactionsCount] = await Promise.all([
      app.pg.query('SELECT COUNT(*) as count FROM agencies'),
      app.pg.query('SELECT COUNT(*) as count FROM users'),
      app.pg.query('SELECT COUNT(*) as count FROM wallets'),
      app.pg.query('SELECT COUNT(*) as count FROM transactions'),
    ]);
    return {
      success: true,
      data: {
        agencies: parseInt(agenciesCount.rows[0].count, 10),
        users: parseInt(usersCount.rows[0].count, 10),
        wallets: parseInt(walletsCount.rows[0].count, 10),
        transactions: parseInt(transactionsCount.rows[0].count, 10),
      }
    };
  });

  // GET /platform-audit-logs — logs d'activité plateforme (superadmin uniquement)
  app.get('/platform-audit-logs', async (req, reply) => {
    if (req.user.role !== 'superadmin') return reply.code(403).send({ success: false, error: 'Forbidden' });
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
    const offset = parseInt(req.query.offset || '0', 10);
    const { rows } = await app.pg.query(
      `SELECT al.*, a.name as agency_name, u.email as user_email 
       FROM audit_logs al
       LEFT JOIN agencies a ON al.agency_id = a.id
       LEFT JOIN users u ON al.user_id = u.id
       ORDER BY al.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const { rows: countRows } = await app.pg.query('SELECT COUNT(*)::int AS total FROM audit_logs');
    return {
      success: true,
      data: rows.map(r => ({
        id: r.id,
        agencyId: r.agency_id,
        agencyName: r.agency_name,
        userId: r.user_id,
        userEmail: r.user_email,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        oldValues: r.old_values,
        newValues: r.new_values,
        ipAddress: r.ip_address,
        createdAt: r.created_at,
      })),
      total: countRows[0].total,
    };
  });

  // GET /entitlements — habilitations (droits) de modules de toutes les agences (superadmin uniquement)
  app.get('/entitlements', async (req, reply) => {
    if (req.user.role !== 'superadmin') return reply.code(403).send({ success: false, error: 'Forbidden' });
    const { rows } = await app.pg.query('SELECT agency_id, module_key, granted FROM module_entitlements');
    const result = {};
    for (const r of rows) {
      if (!result[r.agency_id]) result[r.agency_id] = {};
      result[r.agency_id][r.module_key] = r.granted;
    }
    return { success: true, data: result };
  });

  // PUT /:id/state — suspendre ou réactiver une agence (superadmin uniquement)
  app.put('/:id/state', async (req, reply) => {
    if (req.user.role !== 'superadmin') return reply.code(403).send({ success: false, error: 'Forbidden' });
    const { id } = req.params;
    const { state } = req.body || {};
    if (state !== 'active' && state !== 'suspendue') {
      return reply.code(400).send({ success: false, error: 'Etat_Agence invalide' });
    }
    const isActive = state === 'active';
    const { rows } = await app.pg.query(
      'UPDATE agencies SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
      [id, isActive]
    );
    if (rows.length === 0) return reply.code(404).send({ success: false, error: 'Agence introuvable' });
    const r = rows[0];
    return {
      success: true,
      data: {
        id: r.id,
        name: r.name,
        slug: r.slug,
        owner_id: r.owner_id,
        state: r.is_active === false ? 'suspendue' : 'active',
        currencyCode: r.currency_code,
        settings: r.settings,
      }
    };
  });

  // PUT /:id/entitlements — modifier un droit de module pour une agence (superadmin uniquement)
  app.put('/:id/entitlements', async (req, reply) => {
    if (req.user.role !== 'superadmin') return reply.code(403).send({ success: false, error: 'Forbidden' });
    const { id } = req.params;
    const { moduleName, granted } = req.body || {};
    if (!moduleName) {
      return reply.code(400).send({ success: false, error: 'Nom du module requis' });
    }
    const { rows } = await app.pg.query(
      `INSERT INTO module_entitlements (agency_id, module_key, granted, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (agency_id, module_key)
       DO UPDATE SET granted = EXCLUDED.granted, updated_at = NOW()
       RETURNING *`,
      [id, moduleName, granted === true]
    );
    return { success: true, data: rows[0] };
  });
}
