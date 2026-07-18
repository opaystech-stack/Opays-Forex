import {
  buildManifest,
  legacyToOip,
} from '../lib/oip/registry.js';
import {
  TOOLS,
  extractToolCall,
  resolveKeyword,
  buildToolsRequest,
} from '../lib/oip/semanticRouter.js';
import { tracer } from '../lib/px/tracer.js';

const manifest = buildManifest({
  baseUrl: process.env.API_BASE_URL || 'https://fox.opays.io/api',
});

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

const SAFE_API_PREFIXES = [
  '/api/customers', '/api/transactions', '/api/expenses',
  '/api/loans', '/api/invoices', '/api/wallets', '/api/rates',
];

async function executeApiCall(request, action) {
  if (!SAFE_API_PREFIXES.some((p) => action.path.startsWith(p))) {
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
  if (!res.ok) throw new Error(`api_call ${action.path} -> ${res.status} ${data?.error || ''}`);
  return data;
}

// Mappe un tool_call résolu vers un payload OIP (intent + actions) pour le widget.
function toolCallToOip(call, request) {
  if (!call) return null;
  switch (call.name) {
    case 'find_exchanger_nearby':
      // L'appel API réel est effectué par le Hub Central ; ici on renvoie
      // l'intention + une action de navigation vers la carte/resultats.
      return {
        intent: 'find_exchanger_nearby',
        parameters: call.arguments,
        actions: [{ type: 'notify', text: `Recherche de changeurs dans un rayon de ${call.arguments.radius_km || 5} km…`, level: 'info' }],
      };
    case 'create_customer':
      return {
        intent: 'create_customer',
        parameters: call.arguments,
        actions: [{ type: 'api_call', method: 'POST', path: '/api/customers', body: call.arguments }],
      };
    case 'draft_transaction':
      return {
        intent: 'draft_transaction',
        parameters: call.arguments,
        actions: [{ type: 'api_call', method: 'POST', path: '/api/transactions', body: { status: 'draft', ...call.arguments } }],
      };
    case 'navigate_to':
      return { intent: 'navigate_to', parameters: call.arguments, actions: [{ type: 'navigate_to', target: call.arguments.target }] };
    default:
      return null;
  }
}

// Détermine le tool_call : LLM (mode tools) si clé dispo, sinon fallback keyword.
async function resolveIntent(message, history, request, apiKey, baseURL, geminiApiKey) {
  const systemPrompt =
    'Tu es le Copilote OpaysFox. Utilise les outils (function calling) fournis pour répondre. ' +
    'Réponds en français, poli et court. Si un outil correspond, appelle-le avec les bons arguments.';

  if (apiKey) {
    const model = process.env.OPENROUTER_MODEL || 'kimi-k2.7-code-free';
    const payload = buildToolsRequest({ systemPrompt, message, history, model });
    const naraRes = await fetch(`${baseURL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
    });
    if (!naraRes.ok) {
      const errText = await naraRes.text();
      throw new Error(`Erreur API Nara Router (Kimi): ${naraRes.statusText} - ${errText}`);
    }
    const json = await naraRes.json();
    const call = extractToolCall(json);
    return { call, model, raw: json };
  }

  if (geminiApiKey) {
    const parts = [{ text: systemPrompt }];
    history.forEach((h) => parts.push({ text: `${h.role === 'user' ? 'Client' : 'Assistant'}: ${h.content}` }));
    parts.push({ text: `Client: ${message}` });
    const geminiRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': geminiApiKey },
      body: JSON.stringify({
        contents: [{ parts }],
        tools: [{ functionDeclarations: TOOLS.map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })) }],
      }),
    });
    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      throw new Error(`Erreur API Gemini: ${geminiRes.statusText} - ${errText}`);
    }
    const json = await geminiRes.json();
    const call = extractToolCall(json);
    return { call, model: 'gemini-2.5-flash', raw: json };
  }

  // Pas de clé : fallback déterministe.
  return { call: resolveKeyword(message), model: 'keyword-fallback', raw: null };
}

export default async function agentRoutes(app) {
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', app.requireAccess);
  app.addHook('preHandler', app.requireAgency);

  app.get('/intents', async () => ({
    protocol: manifest.protocol,
    version: manifest.version,
    tools: TOOLS.map((t) => ({ name: t.function.name, description: t.function.description })),
  }));

  app.get('/traces', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (request.user?.role !== 'superadmin' && request.user?.role !== 'admin') {
      return reply.status(403).send({ success: false, error: 'Accès réservé à l’administration.' });
    }
    return { success: true, stats: tracer.stats(), traces: tracer.list(50) };
  });

  app.post('/chat', async (request, reply) => {
    const startedAt = Date.now();
    const traceId = (globalThis.crypto?.randomUUID?.() || `${Date.now()}`);
    let status = 'success', errorMsg = null, model = null, output = null, tokenUsage = null, intent = null, actions = [];

    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      const geminiApiKey = process.env.GEMINI_API_KEY;
      const { message, history = [] } = request.body || {};
      if (!message) { status = 'failure'; errorMsg = 'Le message est obligatoire.'; return reply.status(400).send({ success: false, error: errorMsg }); }

      const promptTokens = estimateTokens(message) + history.reduce((a, h) => a + estimateTokens(h.content), 0);

      const resolved = await resolveIntent(message, history, request, apiKey, baseURL, geminiApiKey);
      model = resolved.model;
      const call = resolved.call;
      const oip = toolCallToOip(call, request);
      intent = oip?.intent || null;
      actions = legacyToOip(oip?.actions || []);

      // Exécution serveur des api_call (création de brouillons, etc.)
      const executed = [];
      for (const a of actions) {
        if (a.type === 'api_call') {
          try { executed.push({ type: 'api_call', path: a.path, ok: true, result: await executeApiCall(request, a) }); }
          catch (e) { executed.push({ type: 'api_call', path: a.path, ok: false, error: e.message }); status = 'failure'; errorMsg = e.message; }
        }
      }

      const outputTokens = estimateTokens(JSON.stringify(oip || {}));
      tokenUsage = {
        promptTokens,
        outputTokens,
        totalTokens: promptTokens + outputTokens,
        estimatedCostUsd: estimateCost(model, promptTokens, outputTokens),
      };
      output = { intent, actions, executed, toolCall: call };

      tracer.record({ traceId, intent, model, input: message, output, tokenUsage, status, error: errorMsg, durationMs: Date.now() - startedAt });

      return reply.send({
        success: true,
        protocol: manifest.protocol,
        version: manifest.version,
        response: oip ? `Intention reconnue : ${intent}.` : 'Je n’ai pas pu associer cette demande à une action.',
        intent,
        parameters: oip?.parameters || {},
        actions,
        executed,
        tokenUsage,
      });
    } catch (error) {
      status = 'failure'; errorMsg = error.message || 'Erreur du copilote';
      app.log.error(error);
      tracer.record({ traceId, intent, model, input: request.body?.message, output, tokenUsage, status, error: errorMsg, durationMs: Date.now() - startedAt });
      return reply.status(500).send({ success: false, error: errorMsg });
    }
  });

  // Proxy sécurisé (inchangé).
  app.post('/proxy/chat/completions', async (request, reply) => {
    try {
      const apiKey = process.env.OPENROUTER_API_KEY || process.env.KIMI_API_KEY || process.env.NARA_API_KEY;
      const baseURL = process.env.OPENROUTER_BASE_URL || 'https://router.bynara.id/v1';
      if (!apiKey) return reply.status(500).send({ success: false, error: 'Clé API non configurée.' });
      const naraRes = await fetch(`${baseURL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify(request.body),
      });
      if (!naraRes.ok) { const t = await naraRes.text(); throw new Error(`Erreur Nara: ${naraRes.statusText} - ${t}`); }
      return reply.code(naraRes.status).send(await naraRes.json());
    } catch (error) { app.log.error(error); return reply.status(500).send({ success: false, error: error.message }); }
  });
}
