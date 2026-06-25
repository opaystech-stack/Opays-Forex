/**
 * Store Zustand de session : conserve le `TenantContext` actif (tenant + magasin).
 *
 * L'isolation multi-tenant double niveau (Req. 7.1) exige qu'un `TenantContext` soit injecté dans
 * chaque accès aux données et chaque requête IA (Req. 16.7). Ce store, alimenté à
 * l'authentification (tâche 9) et au changement de magasin actif (tâche 11.5), expose le contexte
 * courant aux écrans de présentation.
 *
 * Aucune I/O ici : il ne s'agit que de l'état UI de la session active.
 *
 * Feature: mobile-expo-rewrite
 */
import { create } from 'zustand';
import type { TenantContext } from '../../data/repository';

export interface SessionState {
  /** Contexte d'isolation actif, ou `null` tant qu'aucune session n'est établie. */
  readonly context: TenantContext | null;
  /** Définit le contexte actif (auth réussie / changement de magasin). */
  readonly setContext: (context: TenantContext) => void;
  /** Efface le contexte (déconnexion). */
  readonly clear: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  context: null,
  setContext: (context) => set({ context }),
  clear: () => set({ context: null }),
}));
