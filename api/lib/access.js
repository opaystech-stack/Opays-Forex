// Calcul du verdict d'accès — logique PURE, sans dépendance externe.
//
// ATTENTION : depuis la levée de la restriction (juillet 2026), TOUS les
// comptes ont accès sans condition. `accessGranted` est toujours `true`.
// Les champs `trialActive`, `trialEndsAt` et `paidAccess` sont conservés
// pour information / reporting, mais n'ont plus d'effet sur l'accès.
//
// Extrait afin d'être testable isolément (cf. api/lib/tenant.js).

export const TRIAL_DURATION_DAYS = 30;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;

// Détermine si l'accès payant est effectif à l'instant `now`.
// `paidAccessUntil` (optionnel) borne l'accès payant dans le temps : si fourni
// et dépassé, l'accès payant n'est plus effectif. Absent/NULL ⇒ illimité.
export function isPaidAccessEffective(paidAccess, paidAccessUntil, now = Date.now()) {
  if (paidAccess !== true) return false;
  if (paidAccessUntil === null || paidAccessUntil === undefined || paidAccessUntil === '') {
    return true;
  }
  const until = new Date(paidAccessUntil).getTime();
  if (Number.isNaN(until)) return true; // valeur illisible ⇒ on ne révoque pas
  return now < until;
}

// Calcule le verdict d'accès complet à partir des champs d'autorité serveur.
// Retourne un objet additif et stable :
//   { accessGranted, trialActive, trialEndsAt, paidAccess }
//
// Depuis la levée de restriction : `accessGranted` est TOUJOURS `true`.
export function computeAccessVerdict({
  createdAt,
  paidAccess = false,
  paidAccessUntil = null,
  now = Date.now(),
} = {}) {
  const paid = isPaidAccessEffective(paidAccess, paidAccessUntil, now);

  let trialActive = false;
  let trialEndsAt = null;

  const createdTime = createdAt != null ? new Date(createdAt).getTime() : NaN;
  if (!Number.isNaN(createdTime)) {
    trialActive = now - createdTime < TRIAL_DURATION_MS;
    trialEndsAt = new Date(createdTime + TRIAL_DURATION_MS).toISOString();
  } else {
    trialActive = true;
  }

  return {
    accessGranted: true, // Restriction levée : tous les comptes ont accès
    trialActive,
    trialEndsAt,
    paidAccess: paid,
  };
}
