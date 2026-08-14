import crypto from 'crypto';

/**
 * Service de dispatch de Webhooks pour OpaysFox (n8n, Hermes, Odoo).
 * Envoie de manière asynchrone et sécurisée (HMAC SHA-256) les événements métier.
 */

/**
 * Calcule la signature HMAC SHA-256 d'un payload.
 * @param {string} payloadString
 * @param {string} secret
 * @returns {string}
 */
export function generateHmacSignature(payloadString, secret) {
  return crypto.createHmac('sha256', secret).update(payloadString).digest('hex');
}

/**
 * Déclenche l'envoi d'un webhook pour une agence donnée.
 * @param {import('pg').Pool} pool - Pool PostgreSQL
 * @param {string} agencyId - UUID de l'agence
 * @param {string} event - Nom de l'événement (ex: 'transaction.completed')
 * @param {object} data - Données spécifiques de l'événement
 * @param {object} [metadata] - Métadonnées additionnelles (opérateur, source...)
 * @returns {Promise<{ dispatched: boolean, status?: number, error?: string }>}
 */
export async function dispatchWebhook(pool, agencyId, event, data, metadata = {}) {
  if (!pool || !agencyId || !event) {
    return { dispatched: false, reason: 'missing_parameters' };
  }

  try {
    // 1. Récupérer la configuration active du webhook de l'agence
    const { rows } = await pool.query(
      'SELECT id, url, secret, is_active, events FROM agency_webhooks WHERE agency_id = $1',
      [agencyId]
    );

    if (rows.length === 0) {
      return { dispatched: false, reason: 'no_webhook_configured' };
    }

    const config = rows[0];
    if (!config.is_active || !config.url) {
      return { dispatched: false, reason: 'webhook_disabled' };
    }

    const subscribedEvents = Array.isArray(config.events) ? config.events : [];
    if (!subscribedEvents.includes(event) && !subscribedEvents.includes('*')) {
      return { dispatched: false, reason: 'event_not_subscribed' };
    }

    // 2. Construire le payload canonique
    const deliveryId = crypto.randomUUID();
    const payload = {
      event,
      timestamp: new Date().toISOString(),
      agency_id: agencyId,
      delivery_id: deliveryId,
      data,
      metadata: {
        ...metadata,
        version: '1.0',
        source: 'opaysfox-core',
      },
    };

    const payloadString = JSON.stringify(payload);
    const signature = generateHmacSignature(payloadString, config.secret);

    // 3. Exécuter l'appel HTTP POST avec timeout
    const startTime = Date.now();
    let resStatus = 0;
    let resBody = '';
    let reqError = null;

    try {
      const response = await fetch(config.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'OpaysFox-Webhook-Dispatcher/1.0',
          'X-Opays-Event': event,
          'X-Opays-Delivery': deliveryId,
          'X-Opays-Signature': signature,
        },
        body: payloadString,
        signal: AbortSignal.timeout(10000), // 10 secondes max
      });

      resStatus = response.status;
      const text = await response.text();
      resBody = text.slice(0, 1000); // Tronquer les 1000 premiers caractères
    } catch (err) {
      reqError = err.message || 'Network error';
      resStatus = 0;
    }

    const durationMs = Date.now() - startTime;

    // 4. Mettre à jour l'état du webhook et consigner dans les logs
    await pool.query(
      `UPDATE agency_webhooks
         SET last_triggered_at = NOW(),
             last_status = $2,
             last_error = $3,
             updated_at = NOW()
       WHERE id = $1`,
      [config.id, resStatus, reqError]
    ).catch(() => {});

    await pool.query(
      `INSERT INTO webhook_logs (agency_id, event, payload, response_status, response_body, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [agencyId, event, payload, resStatus, resBody || reqError, durationMs]
    ).catch(() => {});

    return {
      dispatched: true,
      deliveryId,
      status: resStatus,
      durationMs,
      error: reqError,
    };
  } catch (globalErr) {
    console.error(`[WebhookDispatcher] Erreur lors du dispatch pour l'agence ${agencyId}:`, globalErr.message);
    return { dispatched: false, error: globalErr.message };
  }
}
