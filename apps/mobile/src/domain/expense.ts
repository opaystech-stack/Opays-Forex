/**
 * Module dépenses — modèle de domaine pur et validation (sans I/O).
 *
 * Le commerçant enregistre des dépenses (`Depense`) selon trois modes de saisie : **vocale**
 * (via le Voice_Gatekeeper), **OCR de reçu**, et **formulaire tactile** ultra-simple (Req. 12.5).
 * En cas d'échec de la voix/OCR — ou si le montant reconnu ne satisfait pas la validation —
 * l'application bascule sur le formulaire tactile en **pré-remplissant les champs reconnus**
 * (Req. 12.6).
 *
 * Conformité OHADA : le montant d'une dépense est un **entier en unités mineures** associé à un
 * **code devise ISO 4217**, jamais un flottant (Req. 12.2, 12.3). La validation délègue aux
 * validateurs transverses de `money.ts` (`isValidAmount`, `isValidIso4217` — tâche 3.1).
 *
 * Chaque dépense est associée à **exactement une** catégorie ; à défaut de sélection, la catégorie
 * par défaut « Non catégorisé » est appliquée (Req. 12.7, Property 34).
 *
 * Ce module ne contient **aucun** effet de bord : il valide une saisie, résout le mode de saisie
 * (voix/OCR → formulaire pré-rempli), et expose la forme `Money` d'une dépense afin qu'elle soit
 * intégrée au calcul de la Marge_Nette (Req. 12.8). La persistance isolée par tenant/magasin et
 * l'enfilage File_Sync sont assurés par la couche Data (`data/expense-service.ts`).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8
 */

import { isValidAmount, isValidIso4217, type Money } from './money';

/** Mode de saisie d'une dépense (design.md § Data Models — `Expense.source`). */
export type ExpenseSource = 'voice' | 'ocr' | 'form';

/** Identifiant stable de la catégorie par défaut « Non catégorisé » (Req. 12.7). */
export const DEFAULT_EXPENSE_CATEGORY_ID = 'non-categorise';

/** Libellé de la catégorie par défaut appliquée à défaut de sélection (Req. 12.7). */
export const DEFAULT_EXPENSE_CATEGORY_LABEL = 'Non catégorisé';

/**
 * Catégorie de dépense (forme métier pure). Le double contexte d'isolation (`tenant_id` ET
 * `store_id`) est porté côté Data via `StoredExpenseCategory`. Conforme à `ExpenseCategory`
 * (design.md § Data Models).
 */
export interface ExpenseCategory {
  readonly id: string;
  readonly label: string;
}

/**
 * Dépense (forme métier pure). Le double contexte d'isolation et le versionnement
 * (`updatedAt`/`version`) sont portés côté Data via `StoredExpense`. Conforme à `Expense`
 * (design.md § Data Models). Le montant est exprimé en **unités mineures entières** + `currency`
 * ISO 4217 (jamais de flottant — Req. 12.2, 12.3).
 */
export interface Expense {
  readonly id: string;
  readonly amountMinor: number;
  readonly currency: string;
  /** Catégorie associée (exactement une — Req. 12.7 ; défaut « Non catégorisé »). */
  readonly categoryId: string;
  readonly source: ExpenseSource;
  readonly createdAt: number;
}

/**
 * Saisie brute d'une dépense (avant validation). Les champs sont optionnels/non typés : la
 * validation détecte le champ manquant/invalide et le nomme en français (Req. 12.4). Une
 * `categoryId` absente déclenche l'application de la catégorie par défaut (Req. 12.7).
 */
export interface ExpenseDraft {
  readonly id?: string | null;
  readonly amountMinor?: number | null;
  readonly currency?: string | null;
  readonly categoryId?: string | null;
  readonly source?: ExpenseSource;
}

/** Champ d'une dépense pouvant être signalé fautif à l'utilisateur (Req. 12.4). */
export type ExpenseField = 'montant' | 'devise';

/** Saisie validée et normalisée, prête à être persistée par la couche Data. */
export interface ValidatedExpenseInput {
  readonly amountMinor: number;
  readonly currency: string;
  /** Catégorie résolue : la sélection de l'utilisateur, ou la catégorie par défaut (Req. 12.7). */
  readonly categoryId: string;
  readonly source: ExpenseSource;
}

/** Résultat de validation d'une saisie de dépense (Req. 12.4). */
export type ExpenseValidation =
  | { readonly valid: true; readonly value: ValidatedExpenseInput }
  | {
      readonly valid: false;
      /** Champ fautif signalé à l'utilisateur. */
      readonly field: ExpenseField;
      /** Message en français indiquant la nature de l'erreur (Req. 12.4). */
      readonly message: string;
    };

/** Message FR : montant invalide (entier 1..999 999 999 999 unités mineures — Req. 12.4). */
export const INVALID_EXPENSE_AMOUNT_MESSAGE =
  'Le montant de la dépense doit être un entier en unités mineures compris entre 1 et 999 999 999 999.';

/** Message FR : code devise absent ou non conforme à ISO 4217 (Req. 12.4). */
export const INVALID_EXPENSE_CURRENCY_MESSAGE =
  "Le code devise est absent ou non conforme à la norme ISO 4217 (3 lettres, p. ex. « CDF »).";

/**
 * Résout la catégorie d'une dépense : la sélection de l'utilisateur si présente et non vide,
 * sinon la catégorie par défaut « Non catégorisé » (Req. 12.7, Property 34).
 */
export function resolveExpenseCategoryId(categoryId?: string | null): string {
  if (typeof categoryId === 'string' && categoryId.trim().length > 0) {
    return categoryId.trim();
  }
  return DEFAULT_EXPENSE_CATEGORY_ID;
}

/**
 * Valide une saisie de dépense (Req. 12.4) et résout sa catégorie (Req. 12.7).
 *
 * Règles (refus = rejet sans persistance, données conservées par l'appelant — Req. 12.4) :
 *  1. **`montant`** : entier strictement positif dans `[1, 999 999 999 999]` unités mineures,
 *     jamais un flottant (`isValidAmount`).
 *  2. **`devise`** : code ISO 4217 à 3 lettres connu (`isValidIso4217`).
 *  3. **`categoryId`** : résolu (défaut « Non catégorisé » si absent — exactement une catégorie).
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne.
 *
 * @returns `{ valid: true, value }` (montant/devise/catégorie/source normalisés) si et seulement
 * si le montant et la devise sont valides ; sinon `{ valid: false, field, message }` en français.
 */
export function validateExpenseInput(draft: ExpenseDraft): ExpenseValidation {
  const amountMinor = typeof draft.amountMinor === 'number' ? draft.amountMinor : NaN;
  if (!isValidAmount(amountMinor)) {
    return { valid: false, field: 'montant', message: INVALID_EXPENSE_AMOUNT_MESSAGE };
  }

  const currency = typeof draft.currency === 'string' ? draft.currency : '';
  if (!isValidIso4217(currency)) {
    return { valid: false, field: 'devise', message: INVALID_EXPENSE_CURRENCY_MESSAGE };
  }

  return {
    valid: true,
    value: {
      amountMinor,
      currency,
      categoryId: resolveExpenseCategoryId(draft.categoryId),
      source: draft.source ?? 'form',
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Résolution du mode de saisie : voix/OCR → formulaire pré-rempli (Req. 12.5, 12.6)
// ---------------------------------------------------------------------------------------------

/** Champs reconnus par la saisie vocale (Voice_Gatekeeper) ou l'OCR de reçu (Req. 12.6). */
export interface RecognizedExpenseFields {
  readonly amountMinor?: number | null;
  readonly currency?: string | null;
  readonly categoryId?: string | null;
}

/**
 * Résultat d'une tentative de reconnaissance vocale/OCR.
 *
 * - `ok: true` : la reconnaissance a abouti et fournit des champs candidats.
 * - `ok: false` : la reconnaissance a échoué ; `partial` contient les champs éventuellement
 *   reconnus (servant à pré-remplir le formulaire, Req. 12.6).
 */
export type ExpenseRecognitionResult =
  | { readonly ok: true; readonly source: 'voice' | 'ocr'; readonly fields: RecognizedExpenseFields }
  | {
      readonly ok: false;
      readonly source: 'voice' | 'ocr';
      readonly partial?: RecognizedExpenseFields;
    };

/**
 * Résolution d'une saisie issue d'un mode reconnu (voix/OCR) :
 *
 * - `ready` : la reconnaissance a abouti ET le montant/devise satisfont la validation ; la dépense
 *   peut être persistée directement (Req. 12.5).
 * - `fallback_form` : la reconnaissance a échoué OU le montant reconnu ne satisfait pas la
 *   validation (Req. 12.6) ; l'application bascule sur le formulaire tactile en pré-remplissant
 *   les champs reconnus, et informe l'utilisateur via `message` (FR).
 */
export type ExpenseEntryResolution =
  | { readonly mode: 'ready'; readonly value: ValidatedExpenseInput }
  | {
      readonly mode: 'fallback_form';
      /** Champs reconnus à pré-remplir dans le formulaire tactile (Req. 12.6). */
      readonly prefill: RecognizedExpenseFields;
      /** Message FR informant du basculement vers le formulaire (Req. 12.6). */
      readonly message: string;
    };

/** Message FR : échec de la reconnaissance vocale, bascule sur le formulaire (Req. 12.6). */
export const VOICE_FALLBACK_MESSAGE =
  "La saisie vocale n'a pas pu être interprétée. Veuillez compléter la dépense dans le formulaire.";

/** Message FR : échec de l'OCR de reçu, bascule sur le formulaire (Req. 12.6). */
export const OCR_FALLBACK_MESSAGE =
  "La lecture du reçu n'a pas pu être interprétée. Veuillez compléter la dépense dans le formulaire.";

/**
 * Résout le mode de saisie d'une dépense reconnue par la voix ou l'OCR (Req. 12.5, 12.6).
 *
 * Si la reconnaissance échoue, ou si les champs reconnus ne satisfont pas la validation
 * (montant/devise — Req. 12.4), renvoie `fallback_form` avec les champs reconnus en pré-remplissage
 * et un message FR. Sinon renvoie `ready` avec la saisie validée prête à persister.
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne (Req. 12.1).
 */
export function resolveExpenseEntry(
  recognition: ExpenseRecognitionResult,
): ExpenseEntryResolution {
  const fallbackMessage =
    recognition.source === 'voice' ? VOICE_FALLBACK_MESSAGE : OCR_FALLBACK_MESSAGE;

  if (!recognition.ok) {
    return {
      mode: 'fallback_form',
      prefill: recognition.partial ?? {},
      message: fallbackMessage,
    };
  }

  const validation = validateExpenseInput({
    amountMinor: recognition.fields.amountMinor,
    currency: recognition.fields.currency,
    categoryId: recognition.fields.categoryId,
    source: recognition.source,
  });

  if (!validation.valid) {
    return {
      mode: 'fallback_form',
      prefill: recognition.fields,
      message: fallbackMessage,
    };
  }

  return { mode: 'ready', value: validation.value };
}

// ---------------------------------------------------------------------------------------------
// Intégration à la Marge_Nette (Req. 12.8)
// ---------------------------------------------------------------------------------------------

/**
 * Expose le montant d'une dépense sous la forme `Money` (unités mineures + ISO 4217), afin qu'elle
 * soit intégrée au calcul de la Marge_Nette = Ventes − Dépenses (Req. 12.8).
 */
export function expenseToMoney(expense: Pick<Expense, 'amountMinor' | 'currency'>): Money {
  return { amountMinor: expense.amountMinor, currency: expense.currency };
}

/**
 * Agrège les montants de dépenses **par devise**, sans jamais additionner des montants de devises
 * différentes (Req. 12.8 — « n'agrégeant que les montants exprimés dans la même devise »).
 *
 * Côté dépenses de la Marge_Nette = Ventes − Dépenses : le calcul de la différence par devise
 * (rapport de rentabilité OHADA) est assuré par le module de reporting dédié, qui consomme cette
 * agrégation.
 *
 * @returns Une `Map` indexée par code devise ISO 4217 → somme des dépenses de cette devise.
 */
export function sumExpensesByCurrency(
  expenses: readonly Pick<Expense, 'amountMinor' | 'currency'>[],
): Map<string, Money> {
  const totals = new Map<string, Money>();
  for (const expense of expenses) {
    const current = totals.get(expense.currency);
    const amountMinor = (current?.amountMinor ?? 0) + expense.amountMinor;
    totals.set(expense.currency, { amountMinor, currency: expense.currency });
  }
  return totals;
}
