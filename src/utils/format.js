// ---------------------------------------------------------------------------
// Helpers de formatage partagés — OpaysFox
// Consolide les fonctions dupliquées dans Clients.jsx, Tickets.jsx,
// Factures.jsx, Abonnements.jsx, Audit.jsx, Dashboard.jsx, etc.
// ---------------------------------------------------------------------------

// --- Formatteurs de dates -------------------------------------------------

/**
 * Formatte une date ISO en "DD/MM/YYYY".
 * Retourne "—" si la valeur est vide ou invalide.
 * @param {string|null|undefined} iso
 * @returns {string}
 */
export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/**
 * Formatte une date ISO en "DD/MM/YYYY HH:mm".
 * Retourne "—" si la valeur est vide ou invalide.
 * @param {string|null|undefined} iso
 * @returns {string}
 */
export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// --- Formatteurs monétaires ------------------------------------------------

const _currencyFmt = (currency) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });

const _numberFmt = (minimumFractionDigits = 2, maximumFractionDigits = 2) =>
  new Intl.NumberFormat('fr-FR', { minimumFractionDigits, maximumFractionDigits });

/**
 * Formatte un montant en USD (ex. "1 234,56 $US").
 * Retourne "—" si la valeur est absente ou non-finie.
 * @param {number|string|null|undefined} value
 * @returns {string}
 */
export function formatUSD(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return _currencyFmt('USD').format(num);
}

/**
 * Formatte un montant en CDF (ex. "1 234,56 CDF").
 * Retourne "—" si la valeur est absente ou non-finie.
 * @param {number|string|null|undefined} value
 * @returns {string}
 */
export function formatCDF(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${_numberFmt().format(num)} CDF`;
}

/**
 * Formatte un montant avec le sigle de la devise fournie.
 * Pour USD utilise le format `style: 'currency'` ; pour les autres devises
 * utilise le format "X XXX,XX <currency>".
 * Retourne "—" si la valeur est absente ou non-finie.
 * @param {number|string|null|undefined} value
 * @param {string} [currency='USD']
 * @returns {string}
 */
export function formatValue(value, currency = 'USD') {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (currency === 'USD') {
    return _currencyFmt('USD').format(num);
  }
  // Pour CDF et autres devises : nombre + code devise
  return `${_numberFmt().format(num)} ${currency}`;
}

/**
 * Formatte un nombre avec les décimales spécifiées (ex. "1 234,56").
 * Retourne "—" si la valeur est absente ou non-finie.
 * @param {number|string|null|undefined} value
 * @param {number} [decimals=2]
 * @returns {string}
 */
export function formatNumber(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return _numberFmt(decimals, decimals).format(num);
}

// --- Badges : retournent { label, color, bg } ------------------------------

/**
 * Badge de statut générique (tickets et assimilés).
 * @param {string} status — 'open'|'ouvert'|'in_progress'|'en_cours'|'closed'|'fermé'|'resolved'
 * @returns {{ label: string, color: string, bg: string }}
 */
export function statusBadge(status) {
  switch (status) {
    case 'open':
    case 'ouvert':
      return { label: 'Ouvert', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    case 'in_progress':
    case 'en_cours':
    case 'in progress':
      return { label: 'En cours', color: '#6366F1', bg: 'rgba(99,102,241,0.1)' };
    case 'closed':
    case 'fermé':
    case 'ferme':
    case 'resolved':
      return { label: 'Fermé', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
    default:
      return { label: status || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

/**
 * Badge de statut KYC.
 * @param {string} status — 'pending'|'verified'|'rejected'
 * @returns {{ label: string, color: string, bg: string }}
 */
export function kycBadge(status) {
  if (!status || status === 'pending') {
    return { label: 'En attente', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
  }
  if (status === 'verified') {
    return { label: 'Vérifié', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
  }
  if (status === 'rejected') {
    return { label: 'Rejeté', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
  }
  return { label: status, color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
}

/**
 * Badge de statut de facture.
 * @param {string} status — 'paid'|'pending'|'overdue'|'cancelled'
 * @returns {{ label: string, color: string, bg: string }}
 */
export function invoiceStatusBadge(status) {
  switch (status) {
    case 'paid':
      return { label: 'Payée', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    case 'pending':
      return { label: 'En attente', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
    case 'overdue':
      return { label: 'En retard', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
    case 'cancelled':
      return { label: 'Annulée', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
    default:
      return { label: status || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

/**
 * Badge de priorité.
 * @param {string} priority — 'low'|'medium'|'high' (ou variantes françaises 'basse'/'moyenne'/'haute')
 * @returns {{ label: string, color: string, bg: string }}
 */
export function priorityBadge(priority) {
  switch (priority) {
    case 'high':
    case 'haute':
      return { label: 'Haute', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
    case 'medium':
    case 'moyenne':
      return { label: 'Moyenne', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
    case 'low':
    case 'basse':
      return { label: 'Basse', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
    default:
      return { label: priority || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
}

/**
 * Badge de statut d'abonnement basé sur la date de renouvellement.
 * @param {object} sub — { renewal_date, renewal_threshold_days }
 * @param {number} [defaultThresholdDays=14] — seuil par défaut si renewal_threshold_days est absent
 * @returns {{ label: string, color: string, bg: string }}
 */
export function subscriptionStatus(sub, defaultThresholdDays = 14) {
  if (!sub || !sub.renewal_date) {
    return { label: 'Inconnu', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
  const now = new Date();
  const renewal = new Date(sub.renewal_date);
  if (Number.isNaN(renewal.getTime())) {
    return { label: 'Inconnu', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
  }
  const diffDays = Math.ceil((renewal - now) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: 'Expiré', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' };
  }
  if (diffDays <= (sub.renewal_threshold_days ?? defaultThresholdDays)) {
    return { label: 'En retard', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' };
  }
  return { label: 'Actif', color: '#10B981', bg: 'rgba(16,185,129,0.1)' };
}

/**
 * Badge d'action d'audit (create/update/delete/login/logout).
 * @param {string} action
 * @returns {{ label: string, color: string, bg: string }}
 */
export function actionBadge(action) {
  const map = {
    create: { label: 'Création', color: '#10B981', bg: 'rgba(16,185,129,0.1)' },
    update: { label: 'Modification', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' },
    delete: { label: 'Suppression', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
    login: { label: 'Connexion', color: '#6366F1', bg: 'rgba(99,102,241,0.1)' },
    logout: { label: 'Déconnexion', color: '#64748B', bg: 'rgba(100,116,139,0.1)' },
  };
  const a = (action || '').toLowerCase();
  return map[a] || { label: action || '—', color: '#64748B', bg: 'rgba(100,116,139,0.1)' };
}