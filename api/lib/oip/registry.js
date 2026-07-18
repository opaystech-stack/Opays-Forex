// Open Intent Protocol (OIP) — registre d'intentions et vocabulaire d'actions.
// Module PUR (aucune dépendance Fastify/PG) : entièrement testable en isolation.
// Source de vérité unique pour le manifest `oip.json`, le prompt système de
// l'agent et la validation des payloads renvoyés par le LLM.

export const OIP_PROTOCOL = 'open-intent-protocol';
export const OIP_VERSION = '1.0';

// Vues navigables de l'application (utilisées par l'action `navigate_to`).
export const PAGE_TARGETS = [
  'dashboard', 'transactions', 'wallets', 'expenses', 'loans', 'clients',
  'factures', 'rapports', 'tickets', 'settings', 'debts', 'admin',
  'transferts', 'abonnements', 'billets', 'remote_orders',
];

// Vocabulaire d'actions OIP standardisé (type -> schéma attendu).
export const OIP_ACTIONS = {
  navigate_to: { description: 'Naviguer vers une vue de la SPA', params: { target: 'string (page id)' } },
  wait: { description: 'Pause dans la séquence d’exécution', params: { duration_ms: 'number' } },
  click: { description: 'Cliquer un élément DOM par texte ou sélecteur CSS', params: { text: 'string?', selector: 'string?' } },
  fill: { description: 'Renseigner un champ de formulaire par placeholder ou sélecteur', params: { placeholder: 'string?', selector: 'string?', value: 'any' } },
  api_call: { description: 'Appel API direct (même origine, cookie de session)', params: { method: 'POST|GET|PUT|DELETE', path: 'string', body: 'object?' } },
  notify: { description: 'Afficher un message UI', params: { text: 'string', level: 'info|success|warn|error?' } },
};

// Chemins API autorisés pour une action `api_call` émise par le copilote.
// Tout le reste (auth, admin, agencies, payments…) est interdit par sécurité.
export const SAFE_API_PREFIXES = [
  '/api/customers',
  '/api/transactions',
  '/api/expenses',
  '/api/loans',
  '/api/invoices',
  '/api/wallets',
  '/api/rates',
];

// Définition des intentions de l'application.
// `actions` sert de SÉQUENCE CANONIQUE (fallback déterministe) ; le LLM peut
// aussi émettre ses propres actions tant qu'elles respectent OIP_ACTIONS.
export const INTENTS = [
  {
    id: 'navigate_to',
    description: 'Naviguer vers une section du tableau de bord (lecture seule).',
    examples: ['Montre-moi mes caisses', 'Va sur les factures', 'Ouvre les rapports'],
    parameters: { target: { type: 'string', enum: PAGE_TARGETS } },
    actions: [{ type: 'navigate_to', target: '{target}' }],
  },
  {
    id: 'check_balances',
    description: 'Afficher les soldes de portefeuilles et positions de caisse.',
    examples: ['Quels sont mes soldes', 'Montre mes caisses'],
    parameters: {},
    actions: [{ type: 'navigate_to', target: 'wallets' }],
  },
  {
    id: 'create_customer',
    description: 'Créer une fiche client (persistée via API).',
    examples: ['Crée un client Modeste', 'Ajoute le client Jean'],
    parameters: {
      name: { type: 'string' },
      phone: { type: 'string', required: false },
      email: { type: 'string', required: false },
    },
    actions: [{
      type: 'api_call', method: 'POST', path: '/api/customers',
      body: { name: '{name}', phone: '{phone}', email: '{email}' },
    }],
  },
  {
    id: 'draft_transaction',
    description: 'Enregistrer une transaction FOREX/transfert en BROUILLON (aucun mouvement de caisse avant validation manuelle).',
    examples: ['Enregistre 100 USD vers 95 EUR', 'Brouillon : envoie 50 000 UGX reçois 13 USD'],
    parameters: {
      type: { type: 'string', enum: ['send', 'receive', 'exchange'] },
      amount_sent: { type: 'number' },
      currency_sent: { type: 'string' },
      amount_received: { type: 'number', required: false },
      currency_received: { type: 'string', required: false },
      rate: { type: 'number', required: false },
      customer: { type: 'string', required: false },
    },
    actions: [{
      type: 'api_call', method: 'POST', path: '/api/transactions',
      body: {
        status: 'draft', type: '{type}', amount_sent: '{amount_sent}', currency_sent: '{currency_sent}',
        amount_received: '{amount_received}', currency_received: '{currency_received}',
        rate: '{rate}', customer_name: '{customer}',
      },
    }],
  },
  {
    id: 'record_expense',
    description: 'Enregistrer une dépense d’exploitation.',
    examples: ['Note une dépense de 20 000 UGX pour le bureau', 'Dépense 15 USD transport'],
    parameters: {
      amount: { type: 'number' },
      currency_code: { type: 'string' },
      category: { type: 'string', required: false },
      note: { type: 'string', required: false },
    },
    actions: [{
      type: 'api_call', method: 'POST', path: '/api/expenses',
      body: { amount: '{amount}', currency_code: '{currency_code}', category: '{category}', note: '{note}' },
    }],
  },
  {
    id: 'record_loan',
    description: 'Enregistrer une entrée de prêt/créance.',
    examples: ['Prêt de 100 USD à Jean', 'Emprunt 50 EUR reçu'],
    parameters: {
      customer_name: { type: 'string' },
      amount: { type: 'number' },
      currency_code: { type: 'string' },
      type: { type: 'string', enum: ['given', 'received'] },
      status: { type: 'string', required: false },
    },
    actions: [{
      type: 'api_call', method: 'POST', path: '/api/loans',
      body: { customer_name: '{customer_name}', amount: '{amount}', currency_code: '{currency_code}', type: '{type}', status: '{status}' },
    }],
  },
  {
    id: 'create_invoice',
    description: 'Créer une facture client.',
    examples: ['Facture 200 USD pour Jean', 'Crée une facture de 50 EUR'],
    parameters: {
      customer_name: { type: 'string' },
      amount: { type: 'number' },
      currency_code: { type: 'string' },
      note: { type: 'string', required: false },
    },
    actions: [{
      type: 'api_call', method: 'POST', path: '/api/invoices',
      body: { customer_name: '{customer_name}', amount: '{amount}', currency_code: '{currency_code}', note: '{note}' },
    }],
  },
];

export const INTENT_IDS = INTENTS.map((i) => i.id);

export function getIntent(id) {
  return INTENTS.find((i) => i.id === id) || null;
}

// Construit le manifest `oip.json` exposé à la racine de l'API.
export function buildManifest({ baseUrl = '', generatedAt } = {}) {
  return {
    protocol: OIP_PROTOCOL,
    version: OIP_VERSION,
    app: { name: 'OpaysFox', baseUrl },
    generatedAt: generatedAt || new Date().toISOString(),
    actions: OIP_ACTIONS,
    intents: INTENTS,
  };
}

// --- Résolution de templates `{token}` dans les actions canoniques ---------
function resolveTemplate(value, params) {
  if (typeof value === 'string') {
    // Token seul (ex: "{amount_sent}") -> préserve le type d'origine (nombre, etc.)
    const solo = value.match(/^\{(\w+)\}$/);
    if (solo) {
      const k = solo[1];
      return params[k] !== undefined && params[k] !== null ? params[k] : `{${k}}`;
    }
    return value.replace(/\{(\w+)\}/g, (_, k) =>
      params[k] !== undefined && params[k] !== null ? String(params[k]) : `{${k}}`
    );
  }
  if (Array.isArray(value)) return value.map((v) => resolveTemplate(v, params));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const rv = resolveTemplate(v, params);
      if (rv === undefined) continue;
      out[k] = rv;
    }
    return out;
  }
  return value;
}

// Supprime les clés dont la valeur contient encore un token non résolu
// (paramètre optionnel absent) — ex: amount_received non fourni.
function pruneUnresolved(value) {
  if (typeof value === 'string') return /\{(\w+)\}/.test(value) ? undefined : value;
  if (Array.isArray(value)) return value.map(pruneUnresolved).filter((v) => v !== undefined);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const rv = pruneUnresolved(v);
      if (rv !== undefined) out[k] = rv;
    }
    return out;
  }
  return value;
}

// Compile les actions canoniques d'une intention avec ses paramètres.
export function compileActions(intentId, params = {}) {
  const intent = getIntent(intentId);
  if (!intent) return { ok: false, error: `Intention inconnue: ${intentId}` };
  const resolved = pruneUnresolved(resolveTemplate(intent.actions, params));
  return { ok: true, actions: resolved };
}

// Normalise les ANCIENS types d'actions (pré-OIP) vers le vocabulaire OIP,
// pour tolérer la dérive de modèle et garantir la compatibilité du widget.
export function legacyToOip(actions) {
  if (!Array.isArray(actions)) return [];
  return actions.map((a) => {
    if (!a || typeof a !== 'object' || !a.type) return a;
    switch (a.type) {
      case 'navigate':
        return { type: 'navigate_to', target: a.target };
      case 'clickText':
        return { type: 'click', text: a.text };
      case 'clickSelector':
        return { type: 'click', selector: a.selector };
      case 'fillText':
        return { type: 'fill', placeholder: a.placeholder, value: a.value };
      case 'fillSelector':
        return { type: 'fill', selector: a.selector, value: a.value };
      case 'wait':
        return { type: 'wait', duration_ms: a.duration };
      default:
        return a;
    }
  });
}

// Valide un payload OIP renvoyé par le LLM.
export function validateOipPayload(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object') return { valid: false, errors: ['payload non objet'] };
  if (typeof obj.response !== 'string') errors.push('response doit être une chaîne');
  if (!Array.isArray(obj.actions)) errors.push('actions doit être un tableau');

  const actions = Array.isArray(obj.actions) ? obj.actions : [];
  actions.forEach((a, i) => {
    if (!a || typeof a !== 'object' || !a.type) {
      errors.push(`action[${i}]: type manquant`);
      return;
    }
    if (!OIP_ACTIONS[a.type]) {
      errors.push(`action[${i}]: type OIP inconnu "${a.type}"`);
      return;
    }
    switch (a.type) {
      case 'navigate_to':
        if (typeof a.target !== 'string' || !PAGE_TARGETS.includes(a.target))
          errors.push(`action[${i}]: navigate_to.target invalide`);
        break;
      case 'wait':
        if (typeof a.duration_ms !== 'number') errors.push(`action[${i}]: wait.duration_ms doit être un nombre`);
        break;
      case 'click':
        if (!a.text && !a.selector) errors.push(`action[${i}]: click nécessite text ou selector`);
        break;
      case 'fill':
        if (!a.placeholder && !a.selector) errors.push(`action[${i}]: fill nécessite placeholder ou selector`);
        if (a.value === undefined) errors.push(`action[${i}]: fill.value requis`);
        break;
      case 'api_call': {
        const methods = ['GET', 'POST', 'PUT', 'DELETE'];
        if (!methods.includes(a.method)) errors.push(`action[${i}]: api_call.method invalide`);
        if (typeof a.path !== 'string' || !a.path.startsWith('/'))
          errors.push(`action[${i}]: api_call.path invalide`);
        else if (!SAFE_API_PREFIXES.some((p) => a.path.startsWith(p)))
          errors.push(`action[${i}]: api_call.path "${a.path}" non autorisé`);
        break;
      }
      case 'notify':
        if (typeof a.text !== 'string') errors.push(`action[${i}]: notify.text requis`);
        break;
      default:
        break;
    }
  });

  return { valid: errors.length === 0, errors };
}

// Construit le bloc d'instructions OIP injecté dans le prompt système.
export function intentSystemPrompt(manifest = buildManifest()) {
  const intentsCompact = JSON.stringify(manifest.intents);
  return `PROTOCOLE OIP (${OIP_PROTOCOL}, Open Intent Protocol) — répondez EN RESPECTANT STRICTEMENT ce schéma.
Vous devez renvoyer un objet JSON unique :
{
  "response": "texte court et poli en français",
  "intent": "un identifiant d'intention parmi ${INTENT_IDS.join(', ')} (ou null)",
  "parameters": { },            // paramètres de l'intention extraits de la demande
  "actions": [ ]                // tableau d'actions OIP standardisées
}

TYPES D'ACTIONS OIP AUTORISÉS :
- { "type": "navigate_to", "target": "<page>" }            // pages: ${PAGE_TARGETS.join(', ')}
- { "type": "wait", "duration_ms": 500 }
- { "type": "click", "text": "Texte du bouton" }           // ou { "type": "click", "selector": "button.submit" }
- { "type": "fill", "placeholder": "Ex: Jean Kabamba", "value": "Modeste" }  // ou { "selector": "...", "value": "..." }
- { "type": "api_call", "method": "POST", "path": "/api/customers", "body": { "name": "Modeste" } }  // appel API direct, même origine, cookie de session
- { "type": "notify", "text": "...", "level": "info" }

RÈGLES DE SÉCURITÉ :
- Pour créer des données, préférez "api_call". Les transactions DOIVENT être créées avec "status":"draft".
- N'utilisez QUE les chemins API autorisés : ${SAFE_API_PREFIXES.join(', ')}.
- Ne modifiez JAMAIS les soldes de caisse : seule la validation manuelle des brouillons le fait.

INTENTIONS DISPONIBLES (avec leurs paramètres) :
${intentsCompact}`;
}
