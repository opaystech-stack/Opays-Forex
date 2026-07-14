/**
 * Store Zustand de l'indicateur de synchronisation : reflet **non bloquant** du
 * statut du SyncEngine (présentation, état UI uniquement, aucune I/O).
 *
 * L'indicateur est purement **observationnel** (Req. 13.6) : il ne déclenche ni
 * n'attend aucune synchronisation. Il reflète le statut courant exposé par le
 * moteur de synchronisation (`SyncEngine.status()`), qui n'est jamais instancié
 * ici mais **injecté** à `refresh()` via une source minimale {@link SyncStatusSource}
 * — la coquille ne dépend donc d'aucun service concret (Req. 13.2, 13.3).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 13.6
 */
import { create } from 'zustand';
import type { SyncStatus } from '../../data/sync-queue';

/**
 * Source minimale du statut de synchronisation (le `SyncEngine` la satisfait via
 * sa méthode `status()`). Injectée pour garder la coquille indépendante du moteur.
 */
export interface SyncStatusSource {
  status(): SyncStatus;
}

export interface SyncStatusStoreState {
  /** Statut courant reflété par l'indicateur (≥ 3 états — Req. 13.6). */
  readonly status: SyncStatus;
  /** Définit directement le statut courant (ex. abonnement aux changements du moteur). */
  readonly setStatus: (status: SyncStatus) => void;
  /** Recopie le statut courant depuis la source injectée, de façon non bloquante. */
  readonly refresh: (source: SyncStatusSource) => void;
}

export const useSyncStatusStore = create<SyncStatusStoreState>((set) => ({
  // Par défaut « synchronisé » : un état non bloquant et neutre tant qu'aucune
  // synchronisation n'est en attente.
  status: 'synced',
  setStatus: (status) => set({ status }),
  refresh: (source) => set({ status: source.status() }),
}));
