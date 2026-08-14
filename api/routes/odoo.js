import { z } from 'zod';
import {
  authenticateOdoo,
  syncAllAgencyWallets,
  postTransactionToOdoo,
} from '../services/odooConnector.js';

const odooConfigSchema = z.object({
  odooUrl: z.string().url('URL Odoo invalide'),
  odooDb: z.string().min(1, 'Nom de base de données requis'),
  username: z.string().min(1, 'Nom d\'utilisateur ou e-mail requis'),
  apiKey: z.string().min(1, 'Clé API ou mot de passe requis'),
  isActive: z.boolean().default(true),
  autoPostMoves: z.boolean().default(false),
  defaultGainLossAccountCode: z.string().default('756000'),
  defaultPartnerAccountCode: z.string().default('411100'),
});

const testConnSchema = z.object({
  odooUrl: z.string().url('URL Odoo invalide'),
  odooDb: z.string().min(1, 'Nom de base requis'),
  username: z.string().min(1, 'Utilisateur requis'),
  apiKey: z.string().min(1, 'Clé API requise'),
});

export default async function odooRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);

  // 1. Lire la configuration Odoo de l'agence
  app.get('/', async (request) => {
    const { rows } = await app.pg.query(
      `SELECT id, odoo_url, odoo_db, username, api_key, is_active, auto_post_moves,
              default_gain_loss_account_code, default_partner_account_code,
              last_sync_at, last_status, last_error, created_at, updated_at
       FROM agency_odoo_configs
       WHERE agency_id = $1`,
      [request.agencyId]
    );

    if (rows.length === 0) {
      return { success: true, data: null };
    }

    const item = rows[0];
    return {
      success: true,
      data: {
        id: item.id,
        odooUrl: item.odoo_url,
        odooDb: item.odoo_db,
        username: item.username,
        apiKey: item.api_key ? '••••••••••••••••' : '',
        hasApiKey: Boolean(item.api_key),
        isActive: item.is_active,
        autoPostMoves: item.auto_post_moves,
        defaultGainLossAccountCode: item.default_gain_loss_account_code,
        defaultPartnerAccountCode: item.default_partner_account_code,
        lastSyncAt: item.last_sync_at,
        lastStatus: item.last_status,
        lastError: item.last_error,
      },
    };
  });

  // 2. Sauvegarder la configuration Odoo
  app.post('/', async (request, reply) => {
    const body = odooConfigSchema.parse(request.body);

    const { rows } = await app.pg.query(
      `INSERT INTO agency_odoo_configs (
         agency_id, odoo_url, odoo_db, username, api_key, is_active, auto_post_moves,
         default_gain_loss_account_code, default_partner_account_code, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       ON CONFLICT (agency_id) DO UPDATE
         SET odoo_url = EXCLUDED.odoo_url,
             odoo_db = EXCLUDED.odoo_db,
             username = EXCLUDED.username,
             api_key = CASE WHEN EXCLUDED.api_key = '' OR EXCLUDED.api_key LIKE '•••%' THEN agency_odoo_configs.api_key ELSE EXCLUDED.api_key END,
             is_active = EXCLUDED.is_active,
             auto_post_moves = EXCLUDED.auto_post_moves,
             default_gain_loss_account_code = EXCLUDED.default_gain_loss_account_code,
             default_partner_account_code = EXCLUDED.default_partner_account_code,
             updated_at = NOW()
       RETURNING *`,
      [
        request.agencyId,
        body.odooUrl,
        body.odooDb,
        body.username,
        body.apiKey,
        body.isActive,
        body.autoPostMoves,
        body.defaultGainLossAccountCode,
        body.defaultPartnerAccountCode,
      ]
    );

    const item = rows[0];
    return reply.send({
      success: true,
      message: 'Configuration Odoo enregistrée avec succès',
      data: {
        id: item.id,
        odooUrl: item.odoo_url,
        odooDb: item.odoo_db,
        username: item.username,
        isActive: item.is_active,
        autoPostMoves: item.auto_post_moves,
        lastSyncAt: item.last_sync_at,
        lastStatus: item.last_status,
      },
    });
  });

  // 3. Tester la connexion JSON-RPC vers Odoo
  app.post('/test', async (request, reply) => {
    let creds = request.body;

    // Si pas de mot de passe fourni, lire depuis la BDD
    if (!creds?.apiKey || creds.apiKey.startsWith('•••')) {
      const { rows } = await app.pg.query(
        'SELECT odoo_url, odoo_db, username, api_key FROM agency_odoo_configs WHERE agency_id = $1',
        [request.agencyId]
      );
      if (rows.length === 0) {
        return reply.status(400).send({ success: false, error: 'Configuration Odoo introuvable' });
      }
      creds = {
        odooUrl: creds.odooUrl || rows[0].odoo_url,
        odooDb: creds.odooDb || rows[0].odoo_db,
        username: creds.username || rows[0].username,
        apiKey: rows[0].api_key,
      };
    }

    const validated = testConnSchema.parse(creds);

    try {
      const startTime = Date.now();
      const auth = await authenticateOdoo(validated);
      const durationMs = Date.now() - startTime;

      await app.pg.query(
        `UPDATE agency_odoo_configs
           SET last_status = 'connected',
               last_error = NULL,
               updated_at = NOW()
         WHERE agency_id = $1`,
        [request.agencyId]
      ).catch(() => {});

      return {
        success: true,
        uid: auth.uid,
        odooVersion: auth.version,
        durationMs,
        message: `Connexion réussie à Odoo (Version : ${auth.version}, UID : ${auth.uid})`,
      };
    } catch (err) {
      await app.pg.query(
        `UPDATE agency_odoo_configs
           SET last_status = 'error',
               last_error = $2,
               updated_at = NOW()
         WHERE agency_id = $1`,
        [request.agencyId, err.message]
      ).catch(() => {});

      return reply.status(400).send({
        success: false,
        error: err.message,
      });
    }
  });

  // 4. Synchroniser tous les wallets de l'agence vers Odoo (account.journal)
  app.post('/sync-wallets', async (request, reply) => {
    const { rows } = await app.pg.query(
      `SELECT odoo_url, odoo_db, username, api_key, is_active
       FROM agency_odoo_configs
       WHERE agency_id = $1`,
      [request.agencyId]
    );

    if (rows.length === 0 || !rows[0].api_key) {
      return reply.status(400).send({
        success: false,
        error: 'Veuillez configurer et enregistrer vos accès Odoo avant de synchroniser',
      });
    }

    const config = {
      odooUrl: rows[0].odoo_url,
      odooDb: rows[0].odoo_db,
      username: rows[0].username,
      apiKey: rows[0].api_key,
    };

    try {
      const synced = await syncAllAgencyWallets(app.pg, request.agencyId, config);
      return {
        success: true,
        message: `${synced.length} caisses synchronisées avec les journaux Odoo`,
        data: synced,
      };
    } catch (err) {
      return reply.status(500).send({
        success: false,
        error: `Échec de synchronisation : ${err.message}`,
      });
    }
  });
}
