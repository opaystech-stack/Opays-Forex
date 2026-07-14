/**
 * AuthService — orchestration de l'authentification par OTP et de la gestion sécurisée des tokens
 * (tâche 9.1, Req. 5.3, 5.4, 5.5, 5.6, 5.7).
 *
 * Responsabilités :
 *   - Déléguer la **décision d'accès** à la logique pure du domaine (`decideOtpAccess`), qui exige
 *     un code à 6 chiffres, correct, d'âge ≤ 5 minutes, et un compteur de tentatives ≤ 5 (Req. 5.5,
 *     5.6 ; Property 15).
 *   - En cas de succès : conserver les tokens (accès + rafraîchissement) **exclusivement** via le
 *     `SecureTokenStore` (adossé à `expo-secure-store`), jamais ailleurs (Req. 5.1, 5.2).
 *   - En cas d'OTP incorrect/expiré/trop de tentatives : refuser l'accès, **ne conserver aucun
 *     token** (effacement défensif du Stockage_Securise), et renvoyer un message d'erreur français
 *     (Req. 5.6).
 *   - En cas d'échec d'écriture/lecture du Stockage_Securise : refuser l'accès authentifié, ne
 *     conserver aucun token, et renvoyer un message d'erreur français **sans exposer** la valeur du
 *     token (Req. 5.7).
 *   - Masquer la valeur des tokens dans toute représentation (le résultat expose un
 *     `RedactableAuthTokens` dont `toString`/`toJSON` substituent un marqueur — Req. 5.3, 5.4).
 *
 * Cette couche ne contient **aucune** logique de décision OTP : celle-ci reste pure et testable
 * dans `src/domain/otp.ts`. Le service ne fait que séquencer décision → persistance sécurisée.
 *
 * Feature: mobile-expo-rewrite
 */
import {
  decideOtpAccess,
  type OtpChallenge,
  type OtpDenialReason,
} from '../domain/otp';
import {
  RedactableAuthTokens,
  type AuthTokens,
  type SecureTokenStore,
} from './secure-token-store';

/** Message d'erreur (français) affiché en cas d'échec de vérification OTP (Req. 5.6). */
export const OTP_VERIFICATION_ERROR_FR =
  'Échec de la vérification du code OTP. Accès refusé.';

/** Message d'erreur (français) affiché en cas d'échec d'accès au Stockage_Securise (Req. 5.7). */
export const SECURE_STORE_ERROR_FR =
  "Échec d'accès au stockage sécurisé. Accès refusé.";

/** Motif d'échec d'accès, incluant les refus OTP et l'échec du stockage sécurisé. */
export type AuthFailureReason = OtpDenialReason | 'secure_store_failure';

/**
 * Résultat d'une tentative d'authentification.
 *
 * En cas de succès, `tokens` est un `RedactableAuthTokens` : ses accesseurs donnent les valeurs
 * réelles au code qui en a besoin, mais toute sérialisation/conversion en chaîne est masquée.
 */
export type AuthResult =
  | { readonly granted: true; readonly tokens: RedactableAuthTokens }
  | {
      readonly granted: false;
      readonly reason: AuthFailureReason;
      readonly message: string;
    };

/**
 * Paramètres d'une tentative d'authentification par OTP.
 *
 * `tokensToGrant` représente les tokens à persister **uniquement** si la vérification réussit
 * (typiquement renvoyés par le backend lors de l'émission/validation du défi). Ils ne sont jamais
 * écrits avant que la décision d'accès soit favorable.
 */
export interface OtpAuthAttempt {
  readonly submittedCode: string;
  readonly challenge: OtpChallenge;
  readonly now: number;
  readonly attemptNumber: number;
  readonly tokensToGrant: AuthTokens;
}

/** Construit le résultat d'échec correspondant à un refus OTP du domaine. */
function otpDenied(reason: OtpDenialReason): AuthResult {
  return { granted: false, reason, message: OTP_VERIFICATION_ERROR_FR };
}

/** Construit le résultat d'échec correspondant à un échec du Stockage_Securise. */
function secureStoreDenied(): AuthResult {
  return {
    granted: false,
    reason: 'secure_store_failure',
    message: SECURE_STORE_ERROR_FR,
  };
}

/**
 * Service d'authentification par OTP adossé au Stockage_Securise.
 *
 * Le service dépend de l'**interface** `SecureTokenStore`, jamais d'une implémentation concrète :
 * il fonctionne aussi bien avec `ExpoSecureTokenStore` (production) qu'avec
 * `InMemorySecureTokenStore` (tests/harnais offline).
 */
export class AuthService {
  constructor(private readonly tokenStore: SecureTokenStore) {}

  /**
   * Vérifie un code OTP et, en cas de succès, persiste les tokens dans le Stockage_Securise.
   *
   * Garanties :
   *   - aucun token n'est écrit tant que la décision d'accès n'est pas favorable ;
   *   - sur refus OTP, tout token résiduel est effacé (best-effort) et aucun nouveau token n'est
   *     conservé ;
   *   - sur échec du Stockage_Securise (écriture), l'accès est refusé et aucun token n'est laissé.
   */
  async authenticateWithOtp(attempt: OtpAuthAttempt): Promise<AuthResult> {
    const decision = decideOtpAccess({
      submittedCode: attempt.submittedCode,
      challenge: attempt.challenge,
      now: attempt.now,
      attemptNumber: attempt.attemptNumber,
    });

    if (!decision.granted) {
      // Refus OTP : ne conserver aucun token (effacement défensif, sans propager une éventuelle
      // erreur de stockage — l'accès est déjà refusé pour motif OTP).
      await this.safeClear();
      return otpDenied(decision.reason);
    }

    // Accès accordé : persister les tokens exclusivement via le Stockage_Securise.
    try {
      await this.tokenStore.setTokens(attempt.tokensToGrant);
    } catch {
      // Échec du Stockage_Securise (Req. 5.7) : refuser l'accès, ne conserver aucun token.
      // Le message ne contient jamais la valeur du token.
      await this.safeClear();
      return secureStoreDenied();
    }

    return { granted: true, tokens: new RedactableAuthTokens(attempt.tokensToGrant) };
  }

  /** Efface les tokens en absorbant toute erreur de stockage (best-effort, ne jamais relancer). */
  private async safeClear(): Promise<void> {
    try {
      await this.tokenStore.clear();
    } catch (error) {
      // L'accès est de toute façon refusé et aucun token n'est exposé : on journalise
      // l'échec d'effacement du stockage sécurisé sans jamais consigner la valeur du token.
      console.warn('Échec de l’effacement du stockage sécurisé des jetons.', error);
    }
  }
}
