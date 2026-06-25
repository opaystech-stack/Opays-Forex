/**
 * Décision d'accès OTP (domaine pur, sans I/O).
 *
 * Cette logique est volontairement **pure et déterministe** : elle ne lit ni n'écrit aucun
 * stockage, n'effectue aucun appel réseau et ne dépend pas de l'horloge système (le temps
 * courant est injecté). Elle est ainsi trivialement testable (tests unitaires + Property 15).
 *
 * Règle métier (Req. 5.5, 5.6 ; design.md Property 15) :
 *   L'accès est accordé **si et seulement si** :
 *     - le code saisi est au format à 6 chiffres ;
 *     - le code saisi est égal au code attendu ;
 *     - l'âge du code (now − issuedAt) est compris dans [0, 5 minutes] ;
 *     - le numéro de tentative consécutive est ≤ 5.
 *   Sinon l'accès est refusé avec un motif explicite ; l'orchestration (AuthService) garantit
 *   alors qu'aucun token n'est conservé dans le Stockage_Securise.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 5.5, 5.6
 */

/** Longueur exacte d'un code OTP (6 chiffres). */
export const OTP_CODE_LENGTH = 6;

/** Durée de validité maximale d'un code OTP : 5 minutes exprimées en millisecondes. */
export const OTP_MAX_AGE_MS = 5 * 60 * 1000;

/** Nombre maximal de tentatives consécutives autorisées. */
export const OTP_MAX_ATTEMPTS = 5;

/** Motif d'un code OTP : exactement 6 chiffres décimaux (aucun espace ni signe). */
const OTP_CODE_PATTERN = /^[0-9]{6}$/;

/**
 * Défi OTP émis pour une session d'authentification.
 *
 * `expectedCode` est le code de référence (6 chiffres) attendu ; `issuedAt` est l'horodatage
 * d'émission en millisecondes epoch, qui sert au calcul de l'expiration.
 */
export interface OtpChallenge {
  readonly expectedCode: string;
  readonly issuedAt: number;
}

/**
 * Entrée de la décision d'accès OTP.
 *
 * - `submittedCode` : code saisi par l'utilisateur.
 * - `challenge` : défi OTP de référence.
 * - `now` : horodatage courant en millisecondes epoch (injecté, jamais lu du système ici).
 * - `attemptNumber` : numéro de la tentative consécutive courante (1 pour la première).
 */
export interface OtpVerificationInput {
  readonly submittedCode: string;
  readonly challenge: OtpChallenge;
  readonly now: number;
  readonly attemptNumber: number;
}

/** Motif de refus d'accès OTP. */
export type OtpDenialReason =
  | 'too_many_attempts'
  | 'invalid_format'
  | 'expired'
  | 'incorrect_code';

/** Résultat de la décision d'accès OTP (type somme exhaustif). */
export type OtpDecision =
  | { readonly granted: true }
  | { readonly granted: false; readonly reason: OtpDenialReason };

/** Indique si une chaîne respecte strictement le format OTP à 6 chiffres. */
export function isValidOtpFormat(code: string): boolean {
  return OTP_CODE_PATTERN.test(code);
}

/**
 * Décide d'accorder ou non l'accès pour une vérification OTP.
 *
 * Fonction **pure** : pour des entrées identiques, le résultat est identique. L'ordre
 * d'évaluation des motifs de refus est volontairement stable (tentatives → format → expiration →
 * code), mais la condition d'octroi reste une équivalence stricte (« si et seulement si »).
 *
 * Requirements: 5.5, 5.6
 */
export function decideOtpAccess(input: OtpVerificationInput): OtpDecision {
  const { submittedCode, challenge, now, attemptNumber } = input;

  // Trop de tentatives consécutives : refus prioritaire (Req. 5.6).
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > OTP_MAX_ATTEMPTS) {
    return { granted: false, reason: 'too_many_attempts' };
  }

  // Format invalide (≠ 6 chiffres).
  if (!isValidOtpFormat(submittedCode)) {
    return { granted: false, reason: 'invalid_format' };
  }

  // Expiration : l'âge doit être dans [0, 5 minutes]. Un `now` antérieur à l'émission
  // (horloge incohérente) est traité comme une expiration par prudence.
  const ageMs = now - challenge.issuedAt;
  if (ageMs < 0 || ageMs > OTP_MAX_AGE_MS) {
    return { granted: false, reason: 'expired' };
  }

  // Code incorrect : comparaison au code attendu (lui-même supposé à 6 chiffres).
  if (!isValidOtpFormat(challenge.expectedCode) || submittedCode !== challenge.expectedCode) {
    return { granted: false, reason: 'incorrect_code' };
  }

  return { granted: true };
}
