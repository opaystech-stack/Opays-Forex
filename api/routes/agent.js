import {
  buildManifest,
  intentSystemPrompt,
  validateOipPayload,
  compileActions,
  legacyToOip,
} from '../lib/oip/registry.js';
import { tracer } from '../lib/px/tracer.js';

const manifest = buildManifest({
  baseUrl: process.env.API_BASE_URL || 'https://fox.opays.io/api',
});

// Estimation de coût en tokens (approximation conservatrice, sans dépendance).
// ~4 caractères par token ; coût par 1k tokens selon modèle (USD).
const TOKEN_COST_PER_1K = {
  'kimi-k2.7-code-free': { in: 0.0006, out: 0.002 },
  'gemini-2.5-flash': { in: 0.00015, out: 0.0006 },
  default: { in: 0.0006, out: 0.002 },
};

function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.round(String(text).length / 4));
}

function estimateCost(model, promptTokens, outputTokens) {
  const rate = TOKEN_COST_PER_1K[model] || TOKEN_COST_PER_1K.default;
  return +(rate.in * (promptTokens / 1000) + rate.out * (outputTokens / 1000)).toFixed(6);
}

// Exécute une action `api_call` côté serveur (même origine logique, scope agence).
// Seuls les préfixes SAFE (définis dans registry) sont autorisés ; la validation
// a déjà eu lieu, mais on revérifie ici par défense en profondeur.
async function executeApiCall(request, action) {
  const allowed = [
    '/api/customers',
    '/api/transactions',
    '/api/expenses',
    '/api/loans',
    '/api/invoices',
    '/api/wallets',
    '/api/rates',
  ];
  if (!allowed.some((p) => action.path.startsWith(p))) {
    throw new Error(`Chemin API non autorisé: ${action.path}`);
  }
  const base = process.env.API_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3001}/api`;
  const res = await fetch(`${base}${action.path}`, {
    method: action.method || 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: request.headers.authorization || '',
      Cookie: request.headers.cookie || '',
    },
    body: action.body ? JSON.stringify(action.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`api_call ${action.path} -> ${res.status} ${data?.error || ''}`);
  }
  return data;
}

export default async function agentRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);
  app.addHook('preHandler', app.requireAgency);

  // Inventaire des intentions OIP (utile pour déboguer / UI).
  app.get('/intents', async () => {
    return {
      protocol: manifest.protocol,
      version: manifest.version,
      intents: manifest.intents.map((i) => ({ id: i.id, description: i.description, examples: i.examples })),
    };
  });

  // Traces PX (observabilité) — admin uniquement via requireAdmin en aval.
  app.get('/traces', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (request.user?.role !== 'superadmin' && request.user?.role !== 'admin') {
      return reply.status(403).send({ success: false, error: 'Accès réservé à l\'administration.' });
    }
    const raw = tracer.stats();
    const rawTraces = tracer.list(50);
    // Remapping vers le format attendu par Audit.jsx (OIP/PX panel)
    const stats = {
      total: raw.count ?? 0,
      success: raw.count != null ? Math.round((raw.successRate ?? 1) * raw.count) : 0,
      failures: raw.count != null ? Math.round((raw.failureRate ?? 0) * raw.count) : 0,
      successRate: raw.successRate ?? null,
      avgLatencyMs: raw.avgDurationMs ?? null,
      // tokens : moyenne sur les traces disponibles si tokenUsage présent
      avgTokens: (() => {
        const withTokens = rawTraces.filter((t) => t.tokenUsage?.totalTokens != null);
        if (!withTokens.length) return null;
        return Math.round(withTokens.reduce((s, t) => s + t.tokenUsage.totalTokens, 0) / withTokens.length);
      })(),
      anomaly: raw.anomaly ?? false,
      intentBreakdown: raw.intentBreakdown ?? {},
    };
    // Adaptation des champs de chaque trace pour le tableau Audit.jsx
    const traces = rawTraces.map((t) => ({
      id: t.traceId,
      timestamp: t.timestamp,
      intent: t.intent,
      model: t.model,
      totalTokens: t.tokenUsage?.totalTokens ?? null,
      latencyMs: t.durationMs,
      status: t.status,
    }));
    return { success: true, stats, traces };
  });

  // Endpoint du Copilote IA — standard OIP (Open Intent Protocol).
  app.post('/chat', async (request, reply) => {
    const startedAt = Date.now();
    const traceId = cryptoRandom();
    let status = 'success';
    let errorMsg = null;
    let model = null;
    let output = null;
    let tokenUsage = null;
    let intent = null;

    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      const geminiApiKey = process.env.GEMINI_API_KEY;

      if (!apiKey && !geminiApiKey) {
        status = 'failure';
        errorMsg = 'Aucune clé API IA configurée sur le serveur.';
        return reply.status(500).send({ success: false, error: errorMsg });
      }

      const { message, history = [] } = request.body || {};
      if (!message) {
        status = 'failure';
        errorMsg = 'Le message est obligatoire.';
        return reply.status(400).send({ success: false, error: errorMsg });
      }

      const agencyId = request.agencyId;

      // 1. Contexte agence (identique à l'existant, requêtes parallèles).
      const [walletsRes, txnsRes, expensesRes, loansRes] = await Promise.all([
        app.pg.query('SELECT id, name, currency_code, balance FROM wallets WHERE agency_id = $1', [agencyId]),
        app.pg.query('SELECT id, type, amount_sent, currency_sent, amount_received, currency_received, rate, status, created_at FROM transactions WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 10', [agencyId]),
        app.pg.query('SELECT id, amount, currency_code, category, note, created_at FROM expenses WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 10', [agencyId]),
        app.pg.query('SELECT id, customer_name, amount, currency_code, type, status FROM loans WHERE agency_id = $1 AND status != \'completed\' LIMIT 10', [agencyId]),
      ]);

      const contextData = {
        wallets: walletsRes.rows.map((w) => ({ name: w.name, devise: w.currency_code, solde: parseFloat(w.balance) })),
        recentTransactions: txnsRes.rows.map((t) => ({
          type: t.type, envoye: `${parseFloat(t.amount_sent)} ${t.currency_sent}`, recu: `${parseFloat(t.amount_received)} ${t.currency_received}`, taux: parseFloat(t.rate), statut: t.status, date: t.created_at,
        })),
        recentExpenses: expensesRes.rows.map((e) => ({ montant: `${parseFloat(e.amount)} ${e.currency_code}`, categorie: e.category, note: e.note, date: e.created_at })),
        loans: loansRes.rows.map((l) => ({ client: l.customer_name, montant: `${parseFloat(l.amount)} ${l.currency_code}`, type: l.type === 'given' ? 'Prêt accordé' : 'Emprunt reçu', statut: l.status })),
      };

      // 2. Prompt système OIP (standardisé) + contexte temps réel.
      const systemPrompt = `${intentSystemPrompt(manifest)}

DONNÉES TEMPS RÉEL DE L'AGENCE :
${JSON.stringify(contextData, null, 2)}

RAPPEL : répondez UNIQUEMENT par l'objet JSON OIP demandé (response, intent, parameters, actions).`;
      const promptTokens = estimateTokens(systemPrompt) + estimateTokens(message) +
        history.reduce((acc, h) => acc + estimateTokens(h.content), 0);

      // 3. Appel LLM (Kimi/Nara ou Gemini fallback) — inchangé fonctionnellement.
      let aiResponseText = '';
      if (apiKey) {
        model = process.env.OPENROUTER_MODEL || 'kimi-k2.7-code-free';
        const completionsUrl = `${baseURL.replace(/\/$/, '')}/chat/completions`;
        const naraRes = await fetch(completionsUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              ...history.map((h) => ({ role: h.role, content: h.content })),
              { role: 'user', content: message },
            ],
            response_format: { type: 'json_object' },
          }),
        });
        if (!naraRes.ok) {
          const errText = await naraRes.text();
          throw new Error(`Erreur API Nara Router (Kimi): ${naraRes.statusText} - ${errText}`);
        }
        const naraJson = await naraRes.json();
        aiResponseText = naraJson.choices?.[0]?.message?.content || '';
      } else {
        model = 'gemini-2.5-flash';
        const parts = [{ text: systemPrompt }];
        history.forEach((h) => parts.push({ text: `${h.role === 'user' ? 'Client' : 'Assistant'}: ${h.content}` }));
        parts.push({ text: `Client: ${message}` });
        const geminiRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': geminiApiKey },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } }),
        });
        if (!geminiRes.ok) {
          const errText = await geminiRes.text();
          throw new Error(`Erreur API Gemini (Fallback): ${geminiRes.statusText} - ${errText}`);
        }
        const geminiJson = await geminiRes.json();
        aiResponseText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '';
      }

      // 4. Parsing + normalisation OIP (compat legacy).
      let parsed = { response: aiResponseText, intent: null, parameters: {}, actions: [] };
      try {
        let cleaned = aiResponseText.trim();
        if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```json\s*/i, '').replace(/```$/, '');
        parsed = { ...parsed, ...JSON.parse(cleaned) };
      } catch (err) {
        app.log.warn('Parsing JSON OIP échoué, fallback texte:', err.message);
      }

      let actions = Array.isArray(parsed.actions) ? parsed.actions : [];
      // Normalise les anciens types d'actions vers OIP.
      actions = legacyToOip(actions);

      // Validation stricte du payload OIP.
      const validation = validateOipPayload({ response: parsed.response, intent: parsed.intent, actions });
      if (!validation.valid) {
        app.log.warn('Payload OIP invalide:', validation.errors);
        // On ne bloque pas : on renvoie quand même la réponse texte, sans actions dangereuses.
        actions = actions.filter((a) => {
          if (a.type === 'api_call') return false; // jamais d'appel non validé
          return true;
        });
      }

      intent = parsed.intent || null;

      // 5. Résolution d'actions canoniques : si l'IA a fourni une intention
      //    connue mais des actions vides/incorrectes, on complète avec la
      //    séquence canonique (fallback déterministe et sûr).
      if (intent && actions.length === 0) {
        const compiled = compileActions(intent, parsed.parameters || {});
        if (compiled.ok) actions = compiled.actions;
      }

      // 6. Exécution serveur des api_call (création de brouillons, etc.).
      const executed = [];
      for (const a of actions) {
        if (a.type === 'api_call') {
          try {
            const r = await executeApiCall(request, a);
            executed.push({ type: 'api_call', path: a.path, ok: true, result: r });
          } catch (e) {
            app.log.error('Échec api_call OIP:', e.message);
            executed.push({ type: 'api_call', path: a.path, ok: false, error: e.message });
            status = 'failure';
            errorMsg = e.message;
          }
        }
      }

      // 7. Métriques tokens / coût.
      const outputTokens = estimateTokens(aiResponseText);
      tokenUsage = {
        promptTokens,
        outputTokens,
        totalTokens: promptTokens + outputTokens,
        estimatedCostUsd: estimateCost(model, promptTokens, outputTokens),
      };

      output = { response: parsed.response || aiResponseText, intent, actions, executed };

      // 8. Enregistrement PX (observabilité).
      tracer.record({
        traceId,
        intent,
        model,
        input: message,
        systemPrompt,
        output,
        actions,
        tokenUsage,
        status,
        error: errorMsg,
        durationMs: Date.now() - startedAt,
      });

      return reply.send({
        success: true,
        protocol: manifest.protocol,
        version: manifest.version,
        response: parsed.response || aiResponseText,
        intent,
        actions,
        executed,
        tokenUsage,
      });
    } catch (error) {
      status = 'failure';
      errorMsg = error.message || 'Erreur du copilote';
      app.log.error(error);
      tracer.record({
        traceId,
        intent,
        model,
        input: request.body?.message,
        output,
        tokenUsage,
        status,
        error: errorMsg,
        durationMs: Date.now() - startedAt,
      });
      return reply.status(500).send({ success: false, error: errorMsg });
    }
  });

  // Proxy sécurisé (inchangé).
  app.post('/proxy/chat/completions', async (request, reply) => {
    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      if (!apiKey) {
        return reply.status(500).send({ success: false, error: 'La clé API (OPENROUTER_API_KEY, KIMI_API_KEY ou NARA_API_KEY) n\'est pas configurée sur le serveur.' });
      }
      const completionsUrl = `${baseURL.replace(/\/$/, '')}/chat/completions`;
      const naraRes = await fetch(completionsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(request.body),
      });
      if (!naraRes.ok) {
        const errText = await naraRes.text();
        throw new Error(`Erreur API Nara Router: ${naraRes.statusText} - ${errText}`);
      }
      const data = await naraRes.json();
      return reply.code(naraRes.status).send(data);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ success: false, error: error.message });
    }
  });
}

function cryptoRandom() {
  try {
    return (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}
