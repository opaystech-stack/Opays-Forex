/**
 * Store Zustand de l'onboarding express (état UI, couche présentation).
 *
 * Rôle :
 *   - Conserver les données saisies au fil des (≤ 2) écrans d'onboarding (Req. 6.2).
 *   - Conserver les données déjà saisies **même** lorsqu'une validation échoue (Req. 6.3) : la
 *     soumission ne réinitialise jamais les champs, elle ne fait que publier les erreurs.
 *   - Déléguer la décision « onboarding complet ou non » à la logique **pure** du domaine
 *     (`validateOnboarding`) — aucune règle métier n'est dupliquée ici (Property 16, tâche 9.6).
 *   - Gérer l'enrichissement de la Base_Connaissances comme étape **optionnelle et non bloquante**
 *     (Req. 6.4, 6.5) : `deferBaseConnaissances()` permet d'atteindre l'accueil sans saisie.
 *
 * Aucune I/O ici : la persistance locale (Expo_SQLite) et l'auth OTP relèvent d'autres couches.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6
 */
import { create } from 'zustand';
import {
  validateOnboarding,
  type OnboardingData,
  type OnboardingFieldError,
  type OnboardingFieldId,
} from '../../domain/onboarding';

/** Devise par défaut : Franc congolais (marché RDC), pré-remplie pour accélérer le parcours. */
export const DEFAULT_CURRENCY = 'CDF';

export interface OnboardingState {
  // --- Champs obligatoires (≤ 3) ---
  readonly phoneNumber: string;
  readonly phoneVerified: boolean;
  readonly commerceName: string;
  readonly currency: string;

  // --- État de validation / progression ---
  readonly errors: readonly OnboardingFieldError[];
  readonly completed: boolean;
  readonly baseConnaissancesDeferred: boolean;
  readonly data: OnboardingData | null;

  // --- Actions ---
  readonly setPhone: (phoneNumber: string, phoneVerified?: boolean) => void;
  readonly setCommerceName: (commerceName: string) => void;
  readonly setCurrency: (currency: string) => void;
  /** Valide la saisie ; renvoie `true` si l'onboarding est complété, `false` sinon. */
  readonly submit: () => boolean;
  /** Erreur courante pour un champ donné (ou `undefined`). */
  readonly errorFor: (field: OnboardingFieldId) => OnboardingFieldError | undefined;
  /** Diffère l'enrichissement de la Base_Connaissances (étape optionnelle, Req. 6.5). */
  readonly deferBaseConnaissances: () => void;
  /** Réinitialise complètement l'état d'onboarding. */
  readonly reset: () => void;
}

const INITIAL = {
  phoneNumber: '',
  phoneVerified: false,
  commerceName: '',
  currency: DEFAULT_CURRENCY,
  errors: [] as readonly OnboardingFieldError[],
  completed: false,
  baseConnaissancesDeferred: false,
  data: null as OnboardingData | null,
};

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  ...INITIAL,

  setPhone: (phoneNumber, phoneVerified = true) =>
    set({ phoneNumber, phoneVerified }),

  setCommerceName: (commerceName) => set({ commerceName }),

  setCurrency: (currency) => set({ currency }),

  submit: () => {
    const { phoneNumber, phoneVerified, commerceName, currency } = get();
    const result = validateOnboarding({
      phoneNumber,
      phoneVerified,
      commerceName,
      currency,
    });

    if (!result.ok) {
      // Conserver les données saisies, publier uniquement les erreurs (Req. 6.3).
      set({ errors: result.errors, completed: false, data: null });
      return false;
    }

    set({ errors: [], completed: true, data: result.data });
    return true;
  },

  errorFor: (field) => get().errors.find((e) => e.field === field),

  deferBaseConnaissances: () => set({ baseConnaissancesDeferred: true }),

  reset: () => set({ ...INITIAL }),
}));
