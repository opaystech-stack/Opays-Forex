/**
 * Validation de l'onboarding express (domaine pur, sans I/O).
 *
 * Cette logique est volontairement **pure et déterministe** : elle ne lit ni n'écrit aucun
 * stockage, n'effectue aucun appel réseau et ne dépend pas de l'horloge système. Elle est ainsi
 * trivialement testable (tests unitaires + Property 16 — tâche 9.6).
 *
 * Règles métier (Req. 6.1, 6.2, 6.3, 6.6 ; design.md Property 16) :
 *   - L'onboarding initial est limité à **au plus 3 champs obligatoires** (numéro de téléphone
 *     vérifié, nom du commerce, devise) répartis sur **au plus 2 écrans** (Req. 6.2).
 *   - L'onboarding aboutit **si et seulement si** tous les champs obligatoires sont présents et
 *     valides (Req. 6.1, 6.3 ; Property 16).
 *   - Sinon il est refusé : les données déjà saisies sont conservées (côté store) et un message
 *     **en français** nomme le ou les champ(s) à corriger (Req. 6.3, 6.6).
 *
 * L'enrichissement de la Base_Connaissances n'est **pas** un champ d'onboarding : c'est une étape
 * optionnelle, distincte et non bloquante (Req. 6.4, 6.5), gérée par la couche présentation.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 6.1, 6.2, 6.3, 6.6
 */
import { isValidIso4217 } from './money';

/** Nombre maximal de champs obligatoires de l'onboarding initial (Req. 6.2). */
export const MAX_ONBOARDING_REQUIRED_FIELDS = 3;

/** Nombre maximal d'écrans de l'onboarding initial (Req. 6.2). */
export const MAX_ONBOARDING_SCREENS = 2;

/** Longueur maximale autorisée pour le nom du commerce. */
export const MAX_COMMERCE_NAME_LENGTH = 100;

/** Identifiants stables des champs obligatoires de l'onboarding. */
export type OnboardingFieldId = 'phoneNumber' | 'commerceName' | 'currency';

/**
 * Libellés français des champs obligatoires (Req. 6.6). Source unique utilisée à la fois par les
 * écrans (étiquettes) et par les messages d'erreur (champ nommé), pour garantir la cohérence.
 */
export const ONBOARDING_FIELD_LABELS_FR: Readonly<Record<OnboardingFieldId, string>> = {
  phoneNumber: 'Numéro de téléphone',
  commerceName: 'Nom du commerce',
  currency: 'Devise',
} as const;

/**
 * Saisie d'onboarding à valider.
 *
 * `phoneVerified` reflète la vérification OTP préalable (tâche 9.1) : un numéro renseigné mais non
 * vérifié n'est pas suffisant pour compléter l'onboarding (Req. 6.1).
 */
export interface OnboardingInput {
  readonly phoneNumber: string;
  readonly phoneVerified: boolean;
  readonly commerceName: string;
  readonly currency: string;
}

/** Données d'onboarding normalisées produites en cas de succès. */
export interface OnboardingData {
  readonly phoneNumber: string;
  readonly commerceName: string;
  readonly currency: string;
}

/** Erreur de validation portant sur un champ précis, avec libellé et message en français. */
export interface OnboardingFieldError {
  readonly field: OnboardingFieldId;
  readonly label: string;
  readonly message: string;
}

/** Résultat de validation de l'onboarding (type somme exhaustif). */
export type OnboardingValidation =
  | { readonly ok: true; readonly data: OnboardingData }
  | { readonly ok: false; readonly errors: readonly OnboardingFieldError[] };

/** Motif d'un numéro de téléphone : optionnel « + » puis 6 à 15 chiffres (espaces ignorés). */
const PHONE_PATTERN = /^\+?[0-9]{6,15}$/;

/** Retire les espaces (et séparateurs courants) d'un numéro de téléphone avant validation. */
function normalizePhone(raw: string): string {
  return raw.replace(/[\s.\-()]/g, '');
}

/** Indique si un numéro de téléphone respecte un format plausible (non vide, 6 à 15 chiffres). */
export function isValidPhoneNumber(raw: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(raw));
}

/**
 * Valide une saisie d'onboarding.
 *
 * Fonction **pure** : pour des entrées identiques, le résultat est identique. Tous les champs sont
 * évalués (les erreurs ne s'arrêtent pas au premier champ fautif) afin de pouvoir nommer
 * **l'ensemble** des champs à corriger en une seule passe (Req. 6.3).
 *
 * Requirements: 6.1, 6.3, 6.6
 */
export function validateOnboarding(input: OnboardingInput): OnboardingValidation {
  const errors: OnboardingFieldError[] = [];

  const phone = normalizePhone(input.phoneNumber ?? '');
  if (phone.length === 0) {
    errors.push(fieldError('phoneNumber', 'Le numéro de téléphone est obligatoire.'));
  } else if (!isValidPhoneNumber(input.phoneNumber)) {
    errors.push(
      fieldError('phoneNumber', 'Le numéro de téléphone est invalide (6 à 15 chiffres).'),
    );
  } else if (!input.phoneVerified) {
    errors.push(
      fieldError('phoneNumber', 'Le numéro de téléphone doit être vérifié par code OTP.'),
    );
  }

  const name = (input.commerceName ?? '').trim();
  if (name.length === 0) {
    errors.push(fieldError('commerceName', 'Le nom du commerce est obligatoire.'));
  } else if (name.length > MAX_COMMERCE_NAME_LENGTH) {
    errors.push(
      fieldError(
        'commerceName',
        `Le nom du commerce ne doit pas dépasser ${MAX_COMMERCE_NAME_LENGTH} caractères.`,
      ),
    );
  }

  const currency = (input.currency ?? '').trim().toUpperCase();
  if (currency.length === 0) {
    errors.push(fieldError('currency', 'La devise est obligatoire.'));
  } else if (!isValidIso4217(currency)) {
    errors.push(
      fieldError('currency', 'La devise doit être un code ISO 4217 valide (3 lettres).'),
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      phoneNumber: phone,
      commerceName: name,
      currency,
    },
  };
}

/** Construit une `OnboardingFieldError` en associant automatiquement le libellé français. */
function fieldError(field: OnboardingFieldId, message: string): OnboardingFieldError {
  return { field, label: ONBOARDING_FIELD_LABELS_FR[field], message };
}
