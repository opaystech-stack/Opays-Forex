/**
 * Store Zustand de la Coquille_Maps : configuration dérivée + contexte d'adaptation
 * (couche présentation, état UI uniquement, aucune I/O).
 *
 * Ce store **n'effectue aucune décision** : il délègue intégralement le calcul de
 * la configuration adaptative à la fonction **pure** {@link deriveShellConfig}
 * (`domain/shell.ts`). Il conserve la dernière {@link ShellConfig} calculée et
 * expose `recompute(input)` pour la (re)calculer lorsque le Role_Connecte ou le
 * Magasin_Actif change (Req. 11.1, 11.2).
 *
 * Comme `deriveShellConfig` est une fonction pure de son entrée, un recalcul ne
 * conserve **aucun résidu** de la configuration précédente (Req. 11.2) : la
 * nouvelle config remplace intégralement l'ancienne.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 11.1, 11.2
 */
import { create } from 'zustand';
import {
  deriveShellConfig,
  type ShellConfig,
  type ShellConfigInput,
} from '../../domain/shell';

export interface ShellStoreState {
  /** Dernière configuration calculée, ou `null` tant qu'aucun rôle n'a été déterminé. */
  readonly config: ShellConfig | null;
  /**
   * Recalcule la configuration de coquille pour l'entrée fournie (Role_Connecte +
   * nombre de magasins accessibles). Remplace intégralement la config précédente
   * (aucun résidu — Req. 11.2).
   */
  readonly recompute: (input: ShellConfigInput) => void;
  /** Réinitialise la configuration (déconnexion / changement de session). */
  readonly clear: () => void;
}

export const useShellStore = create<ShellStoreState>((set) => ({
  config: null,
  recompute: (input) => set({ config: deriveShellConfig(input) }),
  clear: () => set({ config: null }),
}));
