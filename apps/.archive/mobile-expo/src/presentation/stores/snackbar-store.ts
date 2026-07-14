/**
 * Store Zustand de la Snackbar_Contextuelle : enveloppe la file **pure**
 * {@link NotificationQueue} et gère les minuteries d'auto-masquage (présentation).
 *
 * La logique de séquencement (présentation séquentielle, troncature à 120 car.,
 * préservation d'état) est entièrement déléguée au domaine pur
 * (`domain/notification.ts`). Ce store ajoute seulement l'effet de bord temporel
 * exigé par la présentation : une **minuterie de 10 s** qui auto-masque la
 * notification visible **sans la marquer traitée** si aucune action n'est
 * sélectionnée (Req. 6.5), puis présente la suivante (Req. 6.6).
 *
 * - `push`   : enfile une Notification_Urgente (affichée immédiatement si rien
 *   n'est visible, sinon mise en attente) et arme la minuterie si nécessaire.
 * - `treat`  : action « traiter » → masque en marquant traitée, présente la suivante.
 * - `ignore` : action « ignorer » → masque sans marquer traitée, présente la suivante.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 6.3, 6.5, 6.6
 */
import { create } from 'zustand';
import {
  dismissVisible,
  emptyQueue,
  enqueue,
  resolveVisible,
  SNACKBAR_AUTO_DISMISS_MS,
  type NotificationQueue,
  type UrgentNotification,
} from '../../domain/notification';

export interface SnackbarStoreState {
  /** État pur de la file (la tête `visible` est la notification affichée). */
  readonly queue: NotificationQueue;
  /** Enfile une Notification_Urgente (Req. 6.6). */
  readonly push: (n: UrgentNotification) => void;
  /** Action « traiter » : masque en marquant traitée, présente la suivante (Req. 6.6). */
  readonly treat: () => void;
  /** Action « ignorer » : masque sans marquer traitée, présente la suivante (Req. 6.5). */
  readonly ignore: () => void;
}

/**
 * Minuterie d'auto-masquage courante (effet de bord de présentation). Conservée
 * au niveau module : une seule notification est visible à la fois (Req. 6.6),
 * donc une seule minuterie active suffit.
 */
let autoDismissTimer: ReturnType<typeof setTimeout> | null = null;

export const useSnackbarStore = create<SnackbarStoreState>((set, get) => {
  /** Annule la minuterie d'auto-masquage en cours, le cas échéant. */
  function stopTimer(): void {
    if (autoDismissTimer !== null) {
      clearTimeout(autoDismissTimer);
      autoDismissTimer = null;
    }
  }

  /** Arme la minuterie de 10 s s'il y a une notification visible et qu'aucune n'est déjà armée. */
  function ensureTimer(): void {
    if (autoDismissTimer === null && get().queue.visible !== null) {
      autoDismissTimer = setTimeout(onTimeout, SNACKBAR_AUTO_DISMISS_MS);
    }
  }

  /** Échéance : auto-masquage sans marquer traitée (Req. 6.5), puis présentation de la suivante. */
  function onTimeout(): void {
    autoDismissTimer = null;
    set({ queue: dismissVisible(get().queue, false) });
    ensureTimer();
  }

  return {
    queue: emptyQueue(),
    push: (n) => {
      set({ queue: enqueue(get().queue, n) });
      ensureTimer();
    },
    treat: () => {
      stopTimer();
      set({ queue: resolveVisible(get().queue) });
      ensureTimer();
    },
    ignore: () => {
      stopTimer();
      set({ queue: dismissVisible(get().queue, false) });
      ensureTimer();
    },
  };
});
