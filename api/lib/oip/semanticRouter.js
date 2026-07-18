// Routeur sémantique OIP basé sur le Function Calling (style OpenAI « tools »).
// Remplace la correspondance d'intentions statique par une résolution
// LLM-assisted : le modèle (Kimi/Nara/Gemini) choisit un « tool » et remplit
// ses arguments. Conçu pour être compatible avec l'endpoint /chat/completions
// des fournisseurs, en mode « tools » (pas de dépendance CopilotKit).
//
// Le catalogue de tools est la NOUVELLE source de vérité (ex-« registre
// statique »). Chaque tool porte : nom, description, schéma JSON (parameters),
// et une fonction `run` exécutable côté serveur (pour les outils d'action).

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'find_exchanger_nearby',
      description:
        "Recherche les changeurs Forex / Mobile Money à proximité d'un point dans un rayon donné. À utiliser quand l'utilisateur demande un bureau de change, un changeur, ou un point de vente Forex autour d'une ville/coordonnées.",
      parameters: {
        type: 'object',
        properties: {
          lat: { type: 'number', description: 'Latitude du centre de recherche.' },
          lng: { type: 'number', description: 'Longitude du centre de recherche.' },
          radius_km: { type: 'number', description: 'Rayon de recherche en kilomètres (défaut 5).' },
          currency_pair: { type: 'string', description: 'Paire de devises optionnelle, ex: USD-EUR.' },
        },
        required: ['lat', 'lng'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_customer',
      description: "Crée une fiche client. À utiliser pour 'crée un client X'.",
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          phone: { type: 'string' },
          email: { type: 'string' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draft_transaction',
      description:
        "Enregistre une transaction FOREX en BROUILLON (aucun mouvement de caisse). À utiliser pour 'enregistre 100 USD vers 95 EUR'.",
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['send', 'receive', 'exchange'] },
          amount_sent: { type: 'number' },
          currency_sent: { type: 'string' },
          amount_received: { type: 'number' },
          currency_received: { type: 'string' },
          rate: { type: 'number' },
          customer: { type: 'string' },
        },
        required: ['type', 'amount_sent', 'currency_sent'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigate_to',
      description: "Navigue vers une section de l'application.",
      parameters: {
        type: 'object',
        properties: { target: { type: 'string' } },
        required: ['target'],
      },
    },
  },
];

export const TOOL_NAMES = TOOLS.map((t) => t.function.name);

// Retourne un tool par nom.
export function getTool(name) {
  return TOOLS.find((t) => t.function.name === name) || null;
}

// Extrait l'appel de fonction depuis la réponse d'un LLM (plusieurs fournisseurs).
// Supporte : OpenAI-style (choices[].message.tool_calls) et Gemini
// (candidates[].content.parts[].functionCall).
export function extractToolCall(payload) {
  if (!payload) return null;

  // OpenAI / Nara / Kimi
  const msg = payload.choices?.[0]?.message;
  const tc = msg?.tool_calls?.[0];
  if (tc && tc.type === 'function') {
    let args = {};
    try {
      args = typeof tc.function.arguments === 'string' ? JSON.parse(tc.function.arguments) : tc.function.arguments || {};
    } catch {
      args = {};
    }
    return { name: tc.function.name, arguments: args };
  }

  // Gemini
  const part = payload.candidates?.[0]?.content?.parts?.find((p) => p.functionCall);
  if (part?.functionCall) {
    return { name: part.functionCall.name, arguments: part.functionCall.args || {} };
  }

  return null;
}

// Résolution DÉTERMINISTE (fallback sans LLM) basée sur des mots-clés, pour que
// le routeur fonctionne même sans clé API. Permet aussi de tester sans réseau.
export function resolveKeyword(message) {
  const m = (message || '').toLowerCase();
  if (/(changeur|bureau de change|forex|mobile money|point de vente).*(proche|près|rayon|autour|proximité|near)/.test(m) ||
      /(trouve|cherche|recherche).*(changeur|forex)/.test(m)) {
    return { name: 'find_exchanger_nearby', arguments: {} };
  }
  if (/crée? (un )?client/.test(m)) {
    const name = m.match(/client (.+)/)?.[1]?.trim();
    return { name: 'create_customer', arguments: { name: name || '' } };
  }
  if (/enregistre?|brouillon/.test(m) && /(usd|eur|ugx|transaction)/.test(m)) {
    return { name: 'draft_transaction', arguments: {} };
  }
  if (/va (sur|vers)|navigue|ouvre (la|les) /.test(m)) {
    return { name: 'navigate_to', arguments: {} };
  }
  return null;
}

// Construit le corps de requête « tools » pour l'endpoint /chat/completions.
export function buildToolsRequest({ systemPrompt, message, history = [], model = 'kimi-k2.7-code-free' }) {
  return {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: message },
    ],
    tools: TOOLS,
    tool_choice: 'auto',
  };
}
