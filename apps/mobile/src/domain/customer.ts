/**
 * Fiches clients — modèle de domaine pur et validation (sans I/O).
 *
 * Le commerçant enregistre des fiches clients comportant un **nom non vide d'au plus
 * 100 caractères** (Req. 21.1). Toute saisie invalide est rejetée en conservant les
 * données déjà saisies et en nommant le **champ fautif en français** (Req. 21.2). La
 * consultation d'une fiche affiche le **solde de crédit dû**, exprimé en **unités
 * mineures entières** accompagnées du **code devise ISO 4217** (Req. 21.3).
 *
 * Ce module ne contient **aucun** effet de bord : il valide une saisie de
 * création/modification et calcule le solde dû à partir d'entrées de crédit. La
 * persistance isolée par tenant/magasin et l'enfilage File_Sync sont assurés par la
 * couche Data (`data/customer-service.ts`).
 *
 * Property 56 (design.md) : *Pour toute chaîne de nom, la fiche client est acceptée si
 * et seulement si le nom est non vide et de longueur ≤ 100 caractères ; sinon elle est
 * rejetée, les données saisies conservées, et un message indique le champ invalide.*
 * (Le test de propriété nommé relève de la tâche 15.2 et n'est pas couvert ici.)
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 21.1, 21.2, 21.3
 */

import type { Money } from './money';

/**
 * Fiche client (forme métier pure). Le double contexte d'isolation (`tenant_id` ET
 * `store_id`) est porté côté Data via `StoredCustomer`. Conforme à `Customer`
 * (design.md § Data Models) : un client appartient à un magasin (`STORE ||--o{ CUSTOMER`).
 */
export interface Customer {
  readonly id: string;
  /** Nom non vide, ≤ {@link CUSTOMER_NAME_MAX_LENGTH} caractères (Req. 21.1). */
  readonly name: string;
}

/**
 * Saisie brute d'une création/modification de fiche client (avant validation). Les
 * champs sont optionnels/non typés : la validation détecte le champ manquant ou
 * invalide et le nomme (Req. 21.2).
 */
export interface CustomerDraft {
  readonly id?: string | null;
  readonly name?: string | null;
}

/** Champ obligatoire d'une fiche client pouvant être signalé fautif (Req. 21.2). */
export type CustomerField = 'nom';

/** Longueur maximale du nom d'un client (Req. 21.1). */
export const CUSTOMER_NAME_MAX_LENGTH = 100;

/** Saisie validée et normalisée, prête à être persistée par la couche Data. */
export interface ValidatedCustomerInput {
  readonly name: string;
}

/** Résultat de validation d'une saisie de fiche client (Property 56). */
export type CustomerValidation =
  | { readonly valid: true; readonly value: ValidatedCustomerInput }
  | {
      readonly valid: false;
      /** Champ fautif signalé à l'utilisateur. */
      readonly field: CustomerField;
      /** Message en français nommant le champ fautif (Req. 21.2). */
      readonly message: string;
    };

/** Message FR : le nom est obligatoire (Req. 21.2). */
export const MISSING_CUSTOMER_NAME_MESSAGE =
  "Le champ « nom » est obligatoire pour enregistrer un client.";

/** Message FR : nom trop long (Req. 21.2). */
export const CUSTOMER_NAME_TOO_LONG_MESSAGE =
  `Le champ « nom » ne doit pas dépasser ${CUSTOMER_NAME_MAX_LENGTH} caractères.`;

/**
 * Valide une saisie de création/modification de fiche client (Property 56).
 *
 * Règles (refus = rejet sans persistance, données conservées par l'appelant) :
 *  1. **`nom`** obligatoire et non vide après suppression des espaces de bordure (Req. 21.1).
 *  2. **`nom`** de longueur ≤ {@link CUSTOMER_NAME_MAX_LENGTH} caractères (Req. 21.1).
 *
 * La longueur est mesurée sur le nom **après trim** : un nom n'est pas rejeté pour
 * « trop long » à cause d'espaces de bordure qui seront supprimés à la persistance.
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne.
 *
 * @returns `{ valid: true, value }` avec le nom normalisé si et seulement si le nom est
 * non vide et borné ; sinon `{ valid: false, field: 'nom', message }` en français.
 */
export function validateCustomerInput(draft: CustomerDraft): CustomerValidation {
  const name = typeof draft.name === 'string' ? draft.name.trim() : '';
  if (name.length === 0) {
    return { valid: false, field: 'nom', message: MISSING_CUSTOMER_NAME_MESSAGE };
  }
  if (name.length > CUSTOMER_NAME_MAX_LENGTH) {
    return { valid: false, field: 'nom', message: CUSTOMER_NAME_TOO_LONG_MESSAGE };
  }
  return { valid: true, value: { name } };
}

/**
 * Entrée de crédit minimale servant au calcul du solde dû (Req. 21.3).
 *
 * Forme structurelle volontairement réduite : le modèle complet `Credit` (design.md,
 * persistance/validation par la tâche 15.3) lui est assignable. Garder ce type ici
 * permet de calculer et d'afficher le solde dû d'un client sans dépendre de la
 * persistance des crédits.
 */
export interface CustomerCreditEntry {
  /** `credit` augmente le solde dû ; `repayment` le diminue. */
  readonly kind: 'credit' | 'repayment';
  /** Montant en unités mineures entières (jamais de flottant). */
  readonly amountMinor: number;
  /** Code devise ISO 4217 (3 lettres). */
  readonly currency: string;
}

/**
 * Levée lorsqu'on tente de calculer un solde à partir d'entrées de devises différentes.
 * Le solde d'un client est exprimé dans **une seule** devise (cohérence OHADA, cf.
 * `addMoney`).
 */
export class MixedCurrencyBalanceError extends Error {
  constructor(
    readonly expected: string,
    readonly found: string,
  ) {
    super(`Solde inter-devises interdit : ${expected} ≠ ${found}`);
    this.name = 'MixedCurrencyBalanceError';
  }
}

/**
 * Calcule le **solde de crédit dû** d'un client (Req. 21.3) à partir de ses entrées de
 * crédit/remboursement.
 *
 * Solde dû = somme des crédits − somme des remboursements, exprimé en **unités mineures
 * entières** dans la devise commune des entrées.
 *
 * @param entries Entrées de crédit/remboursement du client (même devise).
 * @returns Le solde dû en {@link Money} ; `null` si le client n'a aucun crédit (rien dû).
 * @throws {MixedCurrencyBalanceError} si les entrées mélangent plusieurs devises.
 */
export function customerBalanceDue(
  entries: readonly CustomerCreditEntry[],
): Money | null {
  if (entries.length === 0) {
    return null;
  }
  const currency = entries[0]!.currency;
  let amountMinor = 0;
  for (const entry of entries) {
    if (entry.currency !== currency) {
      throw new MixedCurrencyBalanceError(currency, entry.currency);
    }
    amountMinor += entry.kind === 'credit' ? entry.amountMinor : -entry.amountMinor;
  }
  return { amountMinor, currency };
}

/**
 * Formate un solde dû pour l'affichage (Req. 21.3) : le **montant en unités mineures
 * entières** suivi de son **code devise ISO 4217**, p. ex. `« 150000 CDF »`.
 *
 * @param balance Solde dû ({@link Money}) ou `null` (aucun crédit en cours).
 * @returns La chaîne d'affichage en français.
 */
export function formatBalanceDueFr(balance: Money | null): string {
  if (balance === null) {
    return 'Aucun crédit en cours';
  }
  return `${balance.amountMinor} ${balance.currency}`;
}
