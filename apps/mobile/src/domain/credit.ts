/**
 * Crédits et remboursements clients — modèle de domaine pur et validation (sans I/O).
 *
 * Le commerçant enregistre des opérations de **crédit** (le client doit plus) ou de
 * **remboursement** (le client doit moins) rattachées à une fiche client. Conformité
 * OHADA : le montant est un **entier en unités mineures** associé à un **code devise
 * ISO 4217**, jamais un flottant (Req. 21.4). La validation délègue aux validateurs
 * transverses de `money.ts` (`isValidAmount`, `isValidIso4217` — tâche 3.1).
 *
 * Règle métier propre aux remboursements (Req. 21.5) : un remboursement ne peut pas
 * dépasser le **solde dû** du client (dans la devise de l'opération). Un crédit n'a pas
 * de plafond autre que les bornes de montant.
 *
 * Ce module ne contient **aucun** effet de bord : il valide une saisie de
 * crédit/remboursement à partir du solde dû courant fourni par l'appelant. La
 * persistance isolée par tenant/magasin, l'enfilage File_Sync et le calcul du solde dû
 * à partir des opérations persistées sont assurés par la couche Data
 * (`data/credit-service.ts`). Le solde dû lui-même se calcule via `customerBalanceDue`
 * (domaine `customer.ts`).
 *
 * Property 57 (design.md) : *Pour toute opération de crédit ou de remboursement, elle
 * est acceptée si et seulement si le montant est un entier valide en unités mineures
 * (1..999 999 999 999), le code devise est ISO 4217 valide, et (l'opération n'est pas un
 * remboursement ou le montant ≤ solde dû) ; sinon ni le solde ni la File_Sync ne sont
 * modifiés et un message indique la cause du rejet.* (Le test de propriété nommé relève
 * de la tâche 15.4 et n'est pas couvert ici.)
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 21.4, 21.5
 */

import { isValidAmount, isValidIso4217 } from './money';

/** Nature d'une opération : `credit` augmente le solde dû ; `repayment` le diminue (Req. 21.4). */
export type CreditKind = 'credit' | 'repayment';

/**
 * Opération de crédit/remboursement (forme métier pure). Le double contexte d'isolation
 * (`tenant_id` ET `store_id`) et le versionnement (`updatedAt`/`version`) sont portés côté
 * Data via `StoredCredit`. Conforme à `Credit` (design.md § Data Models). Le montant est
 * exprimé en **unités mineures entières** + `currency` ISO 4217 (jamais de flottant — Req. 21.4).
 */
export interface Credit {
  readonly id: string;
  /** Fiche client à laquelle l'opération est rattachée (`CUSTOMER ||--o{ CREDIT`). */
  readonly customerId: string;
  readonly kind: CreditKind;
  readonly amountMinor: number;
  readonly currency: string;
  readonly createdAt: number;
}

/**
 * Saisie brute d'une opération de crédit/remboursement (avant validation). Les champs sont
 * optionnels/non typés : la validation détecte le champ manquant/invalide et le nomme en
 * français (Req. 21.5).
 */
export interface CreditDraft {
  readonly id?: string | null;
  readonly customerId?: string | null;
  readonly kind?: CreditKind | null;
  readonly amountMinor?: number | null;
  readonly currency?: string | null;
}

/** Champ d'une opération pouvant être signalé fautif à l'utilisateur (Req. 21.5). */
export type CreditField = 'client' | 'type' | 'montant' | 'devise' | 'remboursement';

/** Saisie validée et normalisée, prête à être persistée par la couche Data. */
export interface ValidatedCreditInput {
  readonly customerId: string;
  readonly kind: CreditKind;
  readonly amountMinor: number;
  readonly currency: string;
}

/** Résultat de validation d'une saisie de crédit/remboursement (Property 57). */
export type CreditValidation =
  | { readonly valid: true; readonly value: ValidatedCreditInput }
  | {
      readonly valid: false;
      /** Champ fautif signalé à l'utilisateur. */
      readonly field: CreditField;
      /** Message en français indiquant la cause du rejet (Req. 21.5). */
      readonly message: string;
    };

/** Message FR : fiche client manquante (Req. 21.5). */
export const MISSING_CREDIT_CUSTOMER_MESSAGE =
  "Le client est obligatoire pour enregistrer un crédit ou un remboursement.";

/** Message FR : nature d'opération absente ou inconnue (Req. 21.5). */
export const INVALID_CREDIT_KIND_MESSAGE =
  "Le type d'opération doit être « crédit » ou « remboursement ».";

/** Message FR : montant invalide (entier 1..999 999 999 999 unités mineures — Req. 21.5). */
export const INVALID_CREDIT_AMOUNT_MESSAGE =
  "Le montant doit être un entier en unités mineures compris entre 1 et 999 999 999 999.";

/** Message FR : code devise absent ou non conforme à ISO 4217 (Req. 21.5). */
export const INVALID_CREDIT_CURRENCY_MESSAGE =
  "Le code devise est absent ou non conforme à la norme ISO 4217 (3 lettres, p. ex. « CDF »).";

/** Message FR : remboursement supérieur au solde dû du client (Req. 21.5). */
export const REPAYMENT_EXCEEDS_BALANCE_MESSAGE =
  "Le montant du remboursement ne peut pas dépasser le solde dû du client.";

/**
 * Valide une saisie de crédit/remboursement (Property 57, Req. 21.5).
 *
 * Règles (refus = rejet sans persistance ni enfilage File_Sync, données conservées par
 * l'appelant) :
 *  1. **`client`** (`customerId`) obligatoire et non vide après suppression des espaces.
 *  2. **`type`** (`kind`) ∈ { `credit`, `repayment` }.
 *  3. **`montant`** : entier dans `[1, 999 999 999 999]` unités mineures, jamais un flottant
 *     (`isValidAmount`).
 *  4. **`devise`** : code ISO 4217 à 3 lettres connu (`isValidIso4217`).
 *  5. **`remboursement`** : si `kind === 'repayment'`, le montant doit être ≤ `currentBalanceDueMinor`
 *     (le solde dû courant du client **dans la devise de l'opération**, fourni par l'appelant).
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne. Le solde dû n'est jamais modifié ici.
 *
 * @param draft Saisie brute de l'opération.
 * @param currentBalanceDueMinor Solde dû courant du client dans la devise de l'opération, en
 *   unités mineures entières (0 si le client n'a aucun crédit dans cette devise). Pertinent
 *   uniquement pour un remboursement.
 * @returns `{ valid: true, value }` (normalisé) si et seulement si toutes les règles sont
 *   satisfaites ; sinon `{ valid: false, field, message }` en français.
 */
export function validateCreditInput(
  draft: CreditDraft,
  currentBalanceDueMinor: number,
): CreditValidation {
  const customerId = typeof draft.customerId === 'string' ? draft.customerId.trim() : '';
  if (customerId.length === 0) {
    return { valid: false, field: 'client', message: MISSING_CREDIT_CUSTOMER_MESSAGE };
  }

  const kind = draft.kind;
  if (kind !== 'credit' && kind !== 'repayment') {
    return { valid: false, field: 'type', message: INVALID_CREDIT_KIND_MESSAGE };
  }

  const amountMinor = typeof draft.amountMinor === 'number' ? draft.amountMinor : NaN;
  if (!isValidAmount(amountMinor)) {
    return { valid: false, field: 'montant', message: INVALID_CREDIT_AMOUNT_MESSAGE };
  }

  const currency = typeof draft.currency === 'string' ? draft.currency : '';
  if (!isValidIso4217(currency)) {
    return { valid: false, field: 'devise', message: INVALID_CREDIT_CURRENCY_MESSAGE };
  }

  if (kind === 'repayment' && amountMinor > currentBalanceDueMinor) {
    return { valid: false, field: 'remboursement', message: REPAYMENT_EXCEEDS_BALANCE_MESSAGE };
  }

  return { valid: true, value: { customerId, kind, amountMinor, currency } };
}
