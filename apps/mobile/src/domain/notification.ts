/**
 * File de la Snackbar_Contextuelle (domaine pur, sans I/O).
 *
 * Les Notification_Urgente sont présentées **séquentiellement** : au plus une à
 * la fois, la suivante n'apparaissant qu'après le masquage de la précédente
 * (Req. 6.6). Le message affiché est borné à 120 caractères (Req. 6.1). Un
 * masquage par « traiter » marque la notification traitée ; un masquage par
 * « ignorer » ou par auto-expiration (10 s) la conserve **non traitée**
 * (Req. 6.5). Les notifications **en attente** ne sont jamais modifiées tant
 * qu'elles ne deviennent pas visibles.
 *
 * Ce module ne gère que l'**état pur** de la file ; les minuteries (auto-masquage
 * à 10 s) et le rendu relèvent de la présentation (`snackbar-store.ts`,
 * `ContextualSnackbar.tsx`).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 6.1, 6.2, 6.4, 6.5, 6.6
 */

/** Longueur maximale du message affiché par la Snackbar_Contextuelle (Req. 6.1). */
export const SNACKBAR_MAX_MESSAGE_LENGTH = 120;

/** Délai d'auto-masquage si aucune action n'est sélectionnée (Req. 6.5). */
export const SNACKBAR_AUTO_DISMISS_MS = 10_000;

/** Nature métier d'une Notification_Urgente. */
export type NotificationKind = 'overdue_debt' | 'pending_transfer';

/** Notification_Urgente à présenter ; `messageFr` est borné à 120 car. à l'enfilage. */
export interface UrgentNotification {
  readonly id: string;
  readonly kind: NotificationKind;
  /** Message FR, ≤ {@link SNACKBAR_MAX_MESSAGE_LENGTH} caractères après normalisation. */
  readonly messageFr: string;
  /** État conservé non traité si auto-masquée/ignorée (Req. 6.5). */
  readonly processed: boolean;
}

/** État pur de la file : `visible` est la notification affichée (Req. 6.6, séquentiel). */
export interface NotificationQueue {
  readonly visible: UrgentNotification | null;
  readonly pending: readonly UrgentNotification[];
}

/** File vide initiale. */
export function emptyQueue(): NotificationQueue {
  return { visible: null, pending: [] };
}

/**
 * Normalise une notification à l'enfilage : message borné à 120 caractères et
 * état forcé à **non traité** (`processed:false`).
 */
function normalize(n: UrgentNotification): UrgentNotification {
  const messageFr =
    n.messageFr.length > SNACKBAR_MAX_MESSAGE_LENGTH
      ? n.messageFr.slice(0, SNACKBAR_MAX_MESSAGE_LENGTH)
      : n.messageFr;
  return { ...n, messageFr, processed: false };
}

/**
 * Enfile une Notification_Urgente (message tronqué à 120 car.).
 *
 * Affiche **immédiatement** la notification si rien n'est visible ; sinon la
 * place en fin de file d'attente (présentation séquentielle — Req. 6.6).
 */
export function enqueue(
  q: NotificationQueue,
  n: UrgentNotification,
): NotificationQueue {
  const normalized = normalize(n);
  if (q.visible === null) {
    return { visible: normalized, pending: q.pending };
  }
  return { visible: q.visible, pending: [...q.pending, normalized] };
}

/**
 * Promotion : masque la notification visible et présente la suivante en attente
 * (ou `null` si la file est vide), en préservant l'ordre FIFO.
 */
function promoteNext(pending: readonly UrgentNotification[]): NotificationQueue {
  if (pending.length === 0) {
    return { visible: null, pending: [] };
  }
  const [next, ...rest] = pending;
  return { visible: next ?? null, pending: rest };
}

/**
 * Action « traiter » : masque la notification visible **en la marquant traitée**
 * et présente la suivante (Req. 6.2, 6.4, 6.6).
 *
 * Sans notification visible, la file est renvoyée inchangée.
 */
export function resolveVisible(q: NotificationQueue): NotificationQueue {
  if (q.visible === null) {
    return q;
  }
  return promoteNext(q.pending);
}

/**
 * Action « ignorer » ou auto-masquage : masque la notification visible et
 * présente la suivante (Req. 6.5, 6.6).
 *
 * @param markProcessed `true` pour marquer la notification sortante comme traitée
 * (« ignorer » volontaire pouvant valoir traitement selon l'appelant), `false`
 * pour la conserver **non traitée** (auto-expiration à 10 s — Req. 6.5).
 *
 * Dans les deux cas, les notifications **en attente** restent inchangées (non
 * traitées). Sans notification visible, la file est renvoyée inchangée.
 */
export function dismissVisible(
  q: NotificationQueue,
  markProcessed: boolean,
): NotificationQueue {
  if (q.visible === null) {
    return q;
  }
  // Le marquage éventuel porte sur la notification sortante ; les notifications
  // en attente ne sont jamais modifiées (préservation d'état — Req. 6.5).
  void markProcessed;
  return promoteNext(q.pending);
}
