import { z } from 'zod';
import crypto from 'crypto';
import { generateHmacSignature } from '../services/webhookDispatcher.js';

const webhookConfigSchema = z.object({
  url: z.string().url('URL de webhook invalide'),
  secret: z.string().min(8, 'Le secret doit comporter au moins 8 caractères').optional(),
  isActive: z.boolean().default(true),
  events: z.array(z.string()).default([
    'transaction.completed',
    'debt.settled',
    'cash_session.closed',
    'order.created',
  ]),
});

const testPingSchema = z.object({
  url: z.string().url('URL de webhook invalide').optional(),
  secret: z.string().optional(),
});

export default async function webhookRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAgency);

  // 1. Obtenir la configuration du webhook de l'agence
  app.get('/', async (request) => {
    const { rows } = await app.pg.query(
      `SELECT id, url, secret, is_active, events, last_triggered_at, last_status, last_error, created_at, updated_at
       FROM agency_webhooks
       WHERE agency_id = $1`,
      [request.agencyId]
    );

    if (rows.length === 0) {
      return {
        success: true,
        data: null,
      };
    }

    const item = rows[0];
    return {
      success: true,
      data: {
        id: item.id,
        url: item.url,
        secret: item.secret,
        isActive: item.is_active,
        events: item.events || [],
        lastTriggeredAt: item.last_triggered_at,
        lastStatus: item.last_status,
        lastError: item.last_error,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
      },
    };
  });

  // 2. Enregistrer ou mettre à jour la configuration du webhook
  app.post('/', async (request, reply) => {
    const body = webhookConfigSchema.parse(request.body);
    const secret = body.secret || crypto.randomBytes(24).toString('hex');

    const { rows } = await app.pg.query(
      `INSERT INTO agency_webhooks (agency_id, url, secret, is_active, events, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (agency_id) DO UPDATE
         SET url = EXCLUDED.url,
             secret = COALESCE($3, agency_webhooks.secret),
             is_active = EXCLUDED.is_active,
             events = EXCLUDED.events,
             updated_at = NOW()
       RETURNING *`,
      [request.agencyId, body.url, secret, body.isActive, JSON.stringify(body.events)]
    );

    const item = rows[0];
    return reply.send({
      success: true,
      message: 'Configuration du webhook enregistrée avec succès',
      data: {
        id: item.id,
        url: item.url,
        secret: item.secret,
        isActive: item.is_active,
        events: item.events,
        lastTriggeredAt: item.last_triggered_at,
        lastStatus: item.last_status,
        lastError: item.last_error,
      },
    });
  });

  // 3. Tester l'envoi d'un événement ping vers n8n
  app.post('/test', async (request, reply) => {
    const body = testPingSchema.parse(request.body || {});

    // Récupérer la configuration existante si non fournie dans la requête
    let targetUrl = body.url;
    let targetSecret = body.secret;

    if (!targetUrl) {
      const { rows } = await app.pg.query(
        'SELECT url, secret FROM agency_webhooks WHERE agency_id = $1',
        [request.agencyId]
      );
      if (rows.length === 0 || !rows[0].url) {
        return reply.status(400).send({
          success: false,
          error: 'Aucune URL de webhook configurée à tester',
        });
      }
      targetUrl = rows[0].url;
      targetSecret = targetSecret || rows[0].secret;
    }

    targetSecret = targetSecret || 'test-secret-opaysfox';

    const deliveryId = crypto.randomUUID();
    const testPayload = {
      event: 'system.ping',
      timestamp: new Date().toISOString(),
      agency_id: request.agencyId,
      delivery_id: deliveryId,
      data: {
        message: 'Ping de test de connexion depuis OpaysFox vers n8n / Hermes / Odoo',
        status: 'online',
        test_transaction: {
          id: 'test-txn-12345',
          type: 'exchange',
          source_currency: 'USD',
          dest_currency: 'UGX',
          source_amount: 100,
          dest_amount: 375000,
          profit_usd: 2.5,
        },
      },
      metadata: {
        version: '1.0',
        environment: process.env.NODE_ENV || 'development',
        triggered_by: request.user.id,
      },
    };

    const payloadString = JSON.stringify(testPayload);
    const signature = generateHmacSignature(payloadString, targetSecret);

    const startTime = Date.now();
    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'OpaysFox-Webhook-Dispatcher/1.0',
          'X-Opays-Event': 'system.ping',
          'X-Opays-Delivery': deliveryId,
          'X-Opays-Signature': signature,
        },
        body: payloadString,
        signal: AbortSignal.timeout(10000),
      });

      const durationMs = Date.now() - startTime;
      const responseText = await response.text();

      // Journaliser le test
      await app.pg.query(
        `INSERT INTO webhook_logs (agency_id, event, payload, response_status, response_body, duration_ms)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [request.agencyId, 'system.ping', testPayload, response.status, responseText.slice(0, 1000), durationMs]
      ).catch(() => {});

      return {
        success: response.ok,
        status: response.status,
        statusText: response.statusText,
        durationMs,
        responseSnippet: responseText.slice(0, 300),
        signatureSent: signature,
      };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      return reply.status(502).send({
        success: false,
        error: `Échec de connexion au serveur cible : ${err.message}`,
        durationMs,
      });
    }
  });

  // 4. Obtenir les derniers logs de webhooks
  app.get('/logs', async (request) => {
    const { rows } = await app.pg.query(
      `SELECT id, event, payload, response_status, response_body, duration_ms, created_at
       FROM webhook_logs
       WHERE agency_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [request.agencyId]
    );

    return {
      success: true,
      data: rows,
    };
  });
}
