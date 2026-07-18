// Mapping côté front des actions OIP renvoyées par le copilote.
// Module PUR (pas de DOM, pas de React) : testable en isolation.
// Miroir du vocabulaire défini côté serveur (api/lib/oip/registry.js).

export const OIP_ACTION_TYPES = new Set([
  'navigate_to',
  'wait',
  'click',
  'fill',
  'api_call',
  'notify',
]);

// Anciens types (pré-OIP) tolérés à la réception, remappés vers OIP.
export function normalizeOipActions(actions) {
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

// Libellé lisible d'une action (pour l'historique / le mode pas-à-pas).
export function oipActionLabel(action) {
  if (!action || typeof action !== 'object') return 'Action inconnue';
  switch (action.type) {
    case 'navigate_to':
      return `Naviguer : ${action.target || '—'}`;
    case 'wait':
      return `Pause ${action.duration_ms || 0} ms`;
    case 'click':
      return `Cliquer : ${action.text || action.selector || '—'}`;
    case 'fill':
      return `Saisir « ${action.value ?? ''} » dans ${action.placeholder || action.selector || '—'}`;
    case 'api_call':
      return `${action.method || 'POST'} ${action.path}`;
    case 'notify':
      return `Message : ${action.text || ''}`;
    default:
      return action.type;
  }
}

// Types d'action reconnus (filtre silencieux des actions non gérées).
export function isKnownOipAction(action) {
  return !!(action && typeof action === 'object' && OIP_ACTION_TYPES.has(action.type));
}
