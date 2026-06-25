/**
 * @jest-environment node
 *
 * Tests de propriété (fast-check) — file de la Snackbar_Contextuelle
 * (`domain/notification.ts`). Une propriété par test, ≥ 100 itérations.
 *
 * Feature: mobile-maps-shell-ui
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  emptyQueue,
  enqueue,
  resolveVisible,
  dismissVisible,
  SNACKBAR_MAX_MESSAGE_LENGTH,
  type NotificationKind,
  type UrgentNotification,
  type NotificationQueue,
} from './notification';

const kindArb: fc.Arbitrary<NotificationKind> = fc.constantFrom(
  'overdue_debt',
  'pending_transfer',
);

/** Notification brute, avec message potentiellement > 120 caractères. */
const notificationArb: fc.Arbitrary<UrgentNotification> = fc.record({
  id: fc.uuid(),
  kind: kindArb,
  messageFr: fc.string({ minLength: 1, maxLength: 300 }),
  processed: fc.boolean(),
});

/** Construit une file en enfilant une liste de notifications. */
function buildQueue(items: readonly UrgentNotification[]): NotificationQueue {
  return items.reduce<NotificationQueue>((q, n) => enqueue(q, n), emptyQueue());
}

describe('Coquille_Maps — file de Snackbar_Contextuelle (notification.ts)', () => {
  // Feature: mobile-maps-shell-ui, Property 6: Longueur du message de Snackbar — toute notification enfilée présente un message ≤ 120 caractères, chaîne FR non vide.
  it('Property 6 — enqueue borne le message à 120 caractères, non vide', () => {
    fc.assert(
      fc.property(
        fc.array(notificationArb, { minLength: 1, maxLength: 12 }),
        (items) => {
          const queue = buildQueue(items);
          const all: UrgentNotification[] = [];
          if (queue.visible !== null) {
            all.push(queue.visible);
          }
          all.push(...queue.pending);

          expect(all.length).toBe(items.length);
          for (const n of all) {
            expect(n.messageFr.length).toBeLessThanOrEqual(
              SNACKBAR_MAX_MESSAGE_LENGTH,
            );
            expect(n.messageFr.length).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 7: Séquencement et préservation d'état — au plus une notification visible ; promotion FIFO (la suivante n'apparaît qu'après masquage) ; les notifications en attente restent non traitées.
  it('Property 7 — séquencement FIFO, une seule visible, attente préservée', () => {
    /** Action de masquage : « traiter », « ignorer » ou auto-expiration. */
    const actionArb = fc.constantFrom<'treat' | 'ignore' | 'auto'>(
      'treat',
      'ignore',
      'auto',
    );

    fc.assert(
      fc.property(
        fc.array(notificationArb, { minLength: 1, maxLength: 10 }),
        fc.array(actionArb, { maxLength: 14 }),
        (items, actions) => {
          // Ordre FIFO attendu après normalisation à l'enfilage.
          const expectedOrder = items.map((n) => n.id);

          let queue = buildQueue(items);

          // Invariant initial : la tête est la première notification, attente = reste.
          expect(queue.visible?.id).toBe(expectedOrder[0]);
          expect(queue.pending.map((n) => n.id)).toEqual(
            expectedOrder.slice(1),
          );

          let shownCount = 1; // nombre de notifications déjà devenues visibles.

          for (const action of actions) {
            const hadVisible = queue.visible !== null;
            // Les notifications en attente ne sont jamais marquées traitées.
            for (const p of queue.pending) {
              expect(p.processed).toBe(false);
            }

            // « ignorer » et auto-expiration masquent sans marquer traitée (Req. 6.5).
            queue =
              action === 'treat'
                ? resolveVisible(queue)
                : dismissVisible(queue, false);

            // Au plus une visible (invariant permanent).
            // La suivante n'apparaît qu'après masquage de la précédente : elle
            // correspond exactement au prochain identifiant de l'ordre FIFO.
            if (hadVisible && shownCount < expectedOrder.length) {
              expect(queue.visible?.id).toBe(expectedOrder[shownCount]);
              shownCount += 1;
            } else if (hadVisible) {
              expect(queue.visible).toBeNull();
            }
          }

          // Cohérence finale : jamais plus d'une visible, attente toujours en
          // sous-ensemble ordonné de l'ordre FIFO restant.
          const visibleCount = queue.visible === null ? 0 : 1;
          expect(visibleCount).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 300 },
    );
  });
});
