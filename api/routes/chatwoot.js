import { z } from 'zod';
import { dispatchWebhook } from '../services/webhookDispatcher.js';

const chatwootConfigSchema = z.object({
  websiteToken: z.string().min(1, 'Website token requis'),
  baseUrl: z.string().url('URL Chatwoot invalide').default('https://app.chatwoot.com'),
  apiAccessToken: z.string().optional(),
  inboxId: z.number().int().optional().nullable(),
  accountId: z.number().int().optional().nullable(),
  isActive: z.boolean().default(true),
  autoHumanHandoff: z.boolean().default(true),
});

const testConnSchema = z.object({
  baseUrl: z.string().url().default('https://app.chatwoot.com'),
  apiAccessToken: z.string().min(1, 'API Token requis pour le test'),
});

export default async function chatwootRoutes(app) {
  // Routes protégées pour l'administration
  app.get('/', { preHandler: [app.authenticate, app.requireAgency] }, async (request) => {
    const { rows } = await app.pg.query(
      `SELECT id, website_token, base_url, api_access_token, inbox_id, account_id,
              is_active, auto_human_handoff, last_status, last_error, updated_at
       FROM agency_chatwoot_configs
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
        websiteToken: item.website_token,
        baseUrl: item.base_url,
        apiAccessToken: item.api_access_token ? '••••••••••••••••' : '',
        hasApiToken: Boolean(item.api_access_token),
        inboxId: item.inbox_id,
        accountId: item.account_id,
        isActive: item.is_active,
        autoHumanHandoff: item.auto_human_handoff,
        lastStatus: item.last_status,
        lastError: item.last_error,
        updatedAt: item.updated_at,
      },
    };
  });

  app.post('/', { preHandler: [app.authenticate, app.requireAgency] }, async (request, reply) => {
    const body = chatwootConfigSchema.parse(request.body);

    const { rows } = await app.pg.query(
      `INSERT INTO agency_chatwoot_configs (
         agency_id, website_token, base_url, api_access_token, inbox_id, account_id,
         is_active, auto_human_handoff, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (agency_id) DO UPDATE
         SET website_token = EXCLUDED.website_token,
             base_url = EXCLUDED.base_url,
             api_access_token = CASE WHEN EXCLUDED.api_access_token = '' OR EXCLUDED.api_access_token LIKE '•••%' THEN agency_chatwoot_configs.api_access_token ELSE EXCLUDED.api_access_token END,
             inbox_id = EXCLUDED.inbox_id,
             account_id = EXCLUDED.account_id,
             is_active = EXCLUDED.is_active,
             auto_human_handoff = EXCLUDED.auto_human_handoff,
             updated_at = NOW()
       RETURNING *`,
      [
        request.agencyId,
        body.websiteToken,
        body.baseUrl,
        body.apiAccessToken || null,
        body.inboxId || null,
        body.accountId || null,
        body.isActive,
        body.autoHumanHandoff,
      ]
    );

    const item = rows[0];
    return reply.send({
      success: true,
      message: 'Configuration Chatwoot enregistrée avec succès',
      data: {
        id: item.id,
        websiteToken: item.website_token,
        baseUrl: item.base_url,
        isActive: item.is_active,
        autoHumanHandoff: item.auto_human_handoff,
      },
    });
  });

  // Test de connexion vers l'API Chatwoot
  app.post('/test', { preHandler: [app.authenticate, app.requireAgency] }, async (request, reply) => {
    let creds = request.body || {};

    if (!creds.apiAccessToken || creds.apiAccessToken.startsWith('•••')) {
      const { rows } = await app.pg.query(
        'SELECT base_url, api_access_token FROM agency_chatwoot_configs WHERE agency_id = $1',
        [request.agencyId]
      );
      if (rows.length > 0 && rows[0].api_access_token) {
        creds = {
          baseUrl: creds.baseUrl || rows[0].base_url,
          apiAccessToken: rows[0].api_access_token,
        };
      }
    }

    const validated = testConnSchema.parse(creds);
    const cleanUrl = validated.baseUrl.replace(/\/+$/, '') + '/api/v1/profile';

    try {
      const startTime = Date.now();
      const response = await fetch(cleanUrl, {
        headers: {
          'api_access_token': validated.apiAccessToken,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });

      const durationMs = Date.now() - startTime;
      if (!response.ok) {
        throw new Error(`Chatwoot a retourné le code HTTP ${response.status} (${response.statusText})`);
      }

      const userData = await response.json();
      await app.pg.query(
        `UPDATE agency_chatwoot_configs
           SET last_status = 'connected',
               last_error = NULL,
               updated_at = NOW()
         WHERE agency_id = $1`,
        [request.agencyId]
      ).catch(() => {});

      return {
        success: true,
        userEmail: userData.email || userData.name,
        durationMs,
        message: `Connexion Chatwoot réussie (Compte : ${userData.email || userData.name || 'Agent'})`,
      };
    } catch (err) {
      await app.pg.query(
        `UPDATE agency_chatwoot_configs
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

  // Webhook entrant depuis Chatwoot (pour la gestion du hand-off opérateur humain)
  app.post('/webhook', async (request, reply) => {
    const payload = request.body || {};
    const eventType = payload.event;

    // Détection de demande de transfert humain par mot-clé
    if (eventType === 'message_created' && payload.message_type === 'incoming') {
      const content = (payload.content || '').toLowerCase();
      const humanKeywords = ['humain', 'agent', 'personne', 'parler', 'opérateur', 'bloqué', 'aide', 'urgent'];
      const wantsHuman = humanKeywords.some((kw) => content.includes(kw));

      if (wantsHuman && payload.account?.id) {
        const conversationId = payload.conversation?.id;
        const senderName = payload.sender?.name || 'Client';

        // Émettre un événement n8n pour notifier l'équipe sur WhatsApp / Hermes
        setImmediate(async () => {
          const { rows } = await app.pg.query(
            'SELECT agency_id FROM agency_chatwoot_configs WHERE account_id = $1 OR website_token = $2 LIMIT 1',
            [payload.account.id, payload.inbox?.website_token]
          ).catch(() => ({ rows: [] }));

          if (rows.length > 0) {
            dispatchWebhook(app.pg, rows[0].agency_id, 'chatwoot.handoff_requested', {
              conversation_id: conversationId,
              sender_name: senderName,
              message_snippet: payload.content,
              channel: payload.inbox?.channel_type || 'web_widget',
            }, {
              source: 'chatwoot-webhook',
            }).catch(() => {});
          }
        });
      }
    }

    return reply.status(200).send({ received: true });
  });
}
