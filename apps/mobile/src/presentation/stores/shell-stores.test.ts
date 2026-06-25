/**
 * Tests unitaires des stores d'état UI de la Coquille_Maps (présentation).
 *
 * Couvre : recalcul de la configuration (shell-store), séquencement + minuterie
 * d'auto-masquage 10 s (snackbar-store), élévation au micro (bottom-sheet-store),
 * et reflet non bloquant du statut de sync (sync-status-store).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 6.5, 6.6, 7.6, 11.1, 11.2, 13.6
 */
import { describe, it, expect, jest as jestGlobal, beforeEach, afterEach } from '@jest/globals';
import { useShellStore } from './shell-store';
import { useSnackbarStore } from './snackbar-store';
import { useBottomSheetStore } from './bottom-sheet-store';
import { useSyncStatusStore } from './sync-status-store';
import { emptyQueue, type UrgentNotification } from '../../domain/notification';

function notif(id: string, message = `Message ${id}`): UrgentNotification {
  return { id, kind: 'overdue_debt', messageFr: message, processed: false };
}

describe('useShellStore — recalcul de configuration (Req. 11.1, 11.2)', () => {
  beforeEach(() => useShellStore.getState().clear());

  it('recompute produit une config résolue pour un rôle reconnu', () => {
    useShellStore.getState().recompute({ roles: ['cashier'], accessibleStoreCount: 1 });
    const config = useShellStore.getState().config;
    expect(config).not.toBeNull();
    expect(config?.resolution).toBe('resolved');
    expect(config?.roleButton.route).toBe('/pos');
  });

  it('un recompute remplace intégralement la config précédente (aucun résidu — Req. 11.2)', () => {
    useShellStore.getState().recompute({ roles: ['cashier'], accessibleStoreCount: 1 });
    useShellStore.getState().recompute({ roles: [], accessibleStoreCount: 0 });
    const config = useShellStore.getState().config;
    expect(config?.resolution).toBe('indeterminate');
    expect(config?.chips).toHaveLength(0);
  });
});

describe('useSnackbarStore — séquencement + auto-masquage 10 s (Req. 6.5, 6.6)', () => {
  beforeEach(() => {
    jestGlobal.useFakeTimers();
    useSnackbarStore.setState({ queue: emptyQueue() });
  });
  afterEach(() => {
    jestGlobal.clearAllTimers();
    jestGlobal.useRealTimers();
  });

  it('présente les notifications séquentiellement (Req. 6.6)', () => {
    const store = useSnackbarStore.getState();
    store.push(notif('a'));
    store.push(notif('b'));
    expect(useSnackbarStore.getState().queue.visible?.id).toBe('a');
    useSnackbarStore.getState().treat();
    expect(useSnackbarStore.getState().queue.visible?.id).toBe('b');
    useSnackbarStore.getState().treat();
    expect(useSnackbarStore.getState().queue.visible).toBeNull();
  });

  it('auto-masque après 10 s sans action et présente la suivante (Req. 6.5)', () => {
    const store = useSnackbarStore.getState();
    store.push(notif('a'));
    store.push(notif('b'));
    jestGlobal.advanceTimersByTime(10_000);
    expect(useSnackbarStore.getState().queue.visible?.id).toBe('b');
  });

  it('tronque le message à 120 caractères (Req. 6.1)', () => {
    useSnackbarStore.getState().push(notif('long', 'x'.repeat(200)));
    expect(useSnackbarStore.getState().queue.visible?.messageFr.length).toBe(120);
  });
});

describe('useBottomSheetStore — élévation au micro (Req. 7.6, 9.3)', () => {
  beforeEach(() =>
    useBottomSheetStore.setState({ snap: 'minimized', context: { kind: 'none' }, micListening: false }),
  );

  it('elevateForMic élève le tiroir et présente la transcription', () => {
    useBottomSheetStore.getState().elevateForMic();
    const state = useBottomSheetStore.getState();
    expect(state.snap).toBe('expanded');
    expect(state.context.kind).toBe('transcription');
    expect(state.micListening).toBe(true);
  });
});

describe('useSyncStatusStore — reflet non bloquant du statut (Req. 13.6)', () => {
  beforeEach(() => useSyncStatusStore.setState({ status: 'synced' }));

  it('refresh recopie le statut de la source injectée', () => {
    useSyncStatusStore.getState().refresh({ status: () => 'pending' });
    expect(useSyncStatusStore.getState().status).toBe('pending');
    useSyncStatusStore.getState().refresh({ status: () => 'error' });
    expect(useSyncStatusStore.getState().status).toBe('error');
  });
});
