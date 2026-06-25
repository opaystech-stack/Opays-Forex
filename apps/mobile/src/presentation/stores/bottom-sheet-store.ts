/**
 * Store Zustand du Tiroir_Inferieur : point d'ancrage + données contextuelles +
 * état d'écoute micro (présentation, état UI uniquement, aucune I/O).
 *
 * La décision d'ancrage au glissement relève du domaine pur
 * ({@link SnapPoint} / `resolveSnapPoint` dans `domain/bottom-sheet.ts`) ; ce
 * store conserve seulement l'**état courant** du tiroir :
 *  - `snap`         : point d'ancrage courant (`minimized` / `expanded`) ;
 *  - `context`      : nature des données contextuelles affichées
 *    (panier, détail produit, transcription, ou aucune) ;
 *  - `micListening` : indicateur d'écoute du Gatekeeper_Vocal.
 *
 * `elevateForMic()` élève le tiroir à l'ancrage étendu et bascule son contenu en
 * mode transcription lorsque le Bouton_Micro déclenche l'écoute (Req. 7.6, 9.3).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 7.6, 7.7, 9.3
 */
import { create } from 'zustand';
import type { SnapPoint } from '../../domain/bottom-sheet';

/** Nature des données contextuelles présentées par le Tiroir_Inferieur. */
export type BottomSheetContextKind =
  | 'cart'
  | 'product'
  | 'transcription'
  | 'none';

/** Données contextuelles courantes du tiroir. */
export interface BottomSheetContext {
  readonly kind: BottomSheetContextKind;
  readonly data?: unknown;
}

export interface BottomSheetStoreState {
  /** Point d'ancrage courant. */
  readonly snap: SnapPoint;
  /** Données contextuelles affichées (Req. 7.7 : `none` ⇒ message « aucune donnée »). */
  readonly context: BottomSheetContext;
  /** `true` tant que le Gatekeeper_Vocal écoute (indicateur d'écoute — Req. 9.5). */
  readonly micListening: boolean;
  /** Définit le point d'ancrage courant (issu de `resolveSnapPoint`). */
  readonly setSnap: (snap: SnapPoint) => void;
  /** Définit les données contextuelles affichées par le tiroir. */
  readonly setContext: (context: BottomSheetContext) => void;
  /** Met à jour l'indicateur d'écoute micro. */
  readonly setMicListening: (listening: boolean) => void;
  /**
   * Élève le tiroir à l'ancrage étendu et présente la transcription en cours
   * lorsque le Bouton_Micro déclenche l'écoute (Req. 7.6, 9.3).
   */
  readonly elevateForMic: () => void;
}

export const useBottomSheetStore = create<BottomSheetStoreState>((set) => ({
  snap: 'minimized',
  context: { kind: 'none' },
  micListening: false,
  setSnap: (snap) => set({ snap }),
  setContext: (context) => set({ context }),
  setMicListening: (micListening) => set({ micListening }),
  elevateForMic: () =>
    set({ snap: 'expanded', context: { kind: 'transcription' }, micListening: true }),
}));
