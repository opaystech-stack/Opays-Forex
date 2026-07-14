/**
 * Politique de prix négocié (domaine pur, sans I/O).
 *
 * Chaque article porte un **triplet de prix** exprimé en unités mineures
 * entières (cf. {@link Money}) associé à un code devise ISO 4217 :
 *  - `costMinor`    : Prix_Revient — coût d'achat, **masqué sur les écrans de
 *    vente** (Req. 11.2) ;
 *  - `floorMinor`   : Prix_Plancher — prix minimum autorisé sans dérogation ;
 *  - `initialMinor` : Prix_Initial — prix de vente par défaut au catalogue.
 *
 * L'invariant métier `Prix_Revient ≤ Prix_Plancher ≤ Prix_Initial` (Req. 11.1)
 * protège la marge tout en autorisant la négociation contrôlée : un prix saisi
 * sous le Prix_Plancher est bloqué (Req. 11.4), un prix au moins égal au
 * plancher est autorisé sans Demande_Autorisation_Reduction (Req. 11.5).
 *
 * Ce module se contente de **décider** et de **valider** : la persistance, le
 * rendu et le flux d'autorisation (Demande_Autorisation_Reduction, tâche 21.2)
 * relèvent des couches data / présentation.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 11.1, 11.2, 11.3, 11.4, 11.5
 */

import { isValidAmount, isValidIso4217 } from './money';

/**
 * Triplet de prix immuable d'un article, en unités mineures entières + devise.
 *
 * Respecte l'invariant `costMinor ≤ floorMinor ≤ initialMinor` (Req. 11.1).
 */
export interface PriceTriplet {
  /** Prix_Revient (coût) — masqué sur les écrans de vente (Req. 11.2). */
  readonly costMinor: number;
  /** Prix_Plancher — prix minimum autorisé sans dérogation. */
  readonly floorMinor: number;
  /** Prix_Initial — prix de vente par défaut au catalogue. */
  readonly initialMinor: number;
  /** Code devise ISO 4217 à 3 lettres. */
  readonly currency: string;
}

/**
 * Résultat du contrôle d'un prix saisi vis-à-vis du Prix_Plancher.
 *
 * - `allowed`              : validation autorisée (prix ≥ Prix_Plancher) ;
 * - `blocked_below_floor`  : validation bloquée (prix < Prix_Plancher).
 */
export type PriceCheck = 'allowed' | 'blocked_below_floor';

/**
 * Causes possibles de rejet d'un triplet de prix.
 *  - `invalid_cost` / `invalid_floor` / `invalid_initial` : montant non entier
 *    ou hors bornes [1, 999 999 999 999] ;
 *  - `invalid_currency`  : code devise absent ou non conforme à ISO 4217 ;
 *  - `invariant_violated`: l'ordre `cost ≤ floor ≤ initial` n'est pas respecté.
 */
export type PriceTripletError =
  | 'invalid_cost'
  | 'invalid_floor'
  | 'invalid_initial'
  | 'invalid_currency'
  | 'invariant_violated';

/**
 * Résultat de validation d'un triplet de prix.
 *
 * - succès : `{ valid: true, triplet }` (triplet figé) ;
 * - échec  : `{ valid: false, errors, message }` — aucun état n'est muté, et
 *   `message` est une invite en français nommant la nature des erreurs.
 */
export type PriceTripletValidation =
  | { readonly valid: true; readonly triplet: PriceTriplet }
  | {
      readonly valid: false;
      readonly errors: readonly PriceTripletError[];
      readonly message: string;
    };

/**
 * Vue d'un prix d'article destinée aux **écrans de vente**.
 *
 * Le Prix_Revient (`costMinor`) en est **structurellement absent** (Req. 11.2) :
 * il ne peut donc pas fuiter vers la présentation côté vente.
 */
export interface SalePriceView {
  readonly floorMinor: number;
  readonly initialMinor: number;
  readonly currency: string;
}

/** Libellés français des champs du triplet, pour les messages d'erreur. */
const ERROR_MESSAGES_FR: Readonly<Record<PriceTripletError, string>> = {
  invalid_cost:
    'Le Prix de revient doit être un entier en unités mineures entre 1 et 999 999 999 999.',
  invalid_floor:
    'Le Prix plancher doit être un entier en unités mineures entre 1 et 999 999 999 999.',
  invalid_initial:
    'Le Prix initial doit être un entier en unités mineures entre 1 et 999 999 999 999.',
  invalid_currency:
    'Le code devise est absent ou non conforme à la norme ISO 4217.',
  invariant_violated:
    'Les prix doivent respecter l’ordre : Prix de revient ≤ Prix plancher ≤ Prix initial.',
};

/**
 * Indique si un triplet de prix est valide (Req. 11.1).
 *
 * @returns `true` **si et seulement si** les trois montants sont des entiers
 * valides en unités mineures, la devise est un code ISO 4217 valide, et
 * l'invariant `costMinor ≤ floorMinor ≤ initialMinor` est respecté.
 */
export function isValidPriceTriplet(p: PriceTriplet): boolean {
  return (
    isValidAmount(p.costMinor) &&
    isValidAmount(p.floorMinor) &&
    isValidAmount(p.initialMinor) &&
    isValidIso4217(p.currency) &&
    p.costMinor <= p.floorMinor &&
    p.floorMinor <= p.initialMinor
  );
}

/**
 * Valide un triplet de prix et renvoie un résultat structuré (Req. 11.1).
 *
 * En cas d'échec, **aucun état n'est muté** : la fonction collecte toutes les
 * causes de rejet et fournit un message en français. L'invariant n'est évalué
 * que si les trois montants sont des entiers valides (sinon la comparaison
 * d'ordre n'aurait pas de sens).
 */
export function validatePriceTriplet(p: PriceTriplet): PriceTripletValidation {
  const errors: PriceTripletError[] = [];

  const costOk = isValidAmount(p.costMinor);
  const floorOk = isValidAmount(p.floorMinor);
  const initialOk = isValidAmount(p.initialMinor);

  if (!costOk) {
    errors.push('invalid_cost');
  }
  if (!floorOk) {
    errors.push('invalid_floor');
  }
  if (!initialOk) {
    errors.push('invalid_initial');
  }
  if (!isValidIso4217(p.currency)) {
    errors.push('invalid_currency');
  }

  // L'invariant d'ordre n'est vérifié que sur des montants valides.
  if (
    costOk &&
    floorOk &&
    initialOk &&
    !(p.costMinor <= p.floorMinor && p.floorMinor <= p.initialMinor)
  ) {
    errors.push('invariant_violated');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      message: errors.map((e) => ERROR_MESSAGES_FR[e]).join(' '),
    };
  }

  return {
    valid: true,
    triplet: {
      costMinor: p.costMinor,
      floorMinor: p.floorMinor,
      initialMinor: p.initialMinor,
      currency: p.currency,
    },
  };
}

/**
 * Construit la vue d'un prix destinée aux écrans de vente (Req. 11.2).
 *
 * Le Prix_Revient est **exclu** de la vue retournée : il ne peut donc pas être
 * affiché ni sérialisé côté vente.
 */
export function toSaleView(p: PriceTriplet): SalePriceView {
  return {
    floorMinor: p.floorMinor,
    initialMinor: p.initialMinor,
    currency: p.currency,
  };
}

/**
 * Prix de vente par défaut d'un article : le Prix_Initial (Req. 11.3).
 */
export function defaultUnitPriceMinor(p: PriceTriplet): number {
  return p.initialMinor;
}

/**
 * Prix unitaire appliqué pour une ligne de vente (Req. 11.3).
 *
 * @param p              triplet de prix de l'article.
 * @param negotiatedMinor prix négocié saisi, ou `null`/`undefined` si aucun.
 * @returns le `negotiatedMinor` s'il est fourni (non nul), sinon le Prix_Initial.
 *
 * Note : cette fonction se contente d'appliquer le prix par défaut en l'absence
 * de négociation. L'autorisation d'un prix négocié sous le Prix_Plancher relève
 * de {@link checkNegotiatedPrice} et de la Demande_Autorisation_Reduction.
 */
export function resolveUnitPriceMinor(
  p: PriceTriplet,
  negotiatedMinor?: number | null,
): number {
  return negotiatedMinor === undefined || negotiatedMinor === null
    ? p.initialMinor
    : negotiatedMinor;
}

/**
 * Contrôle un prix saisi vis-à-vis du Prix_Plancher (Req. 11.4, 11.5).
 *
 * @returns `blocked_below_floor` **si et seulement si** `enteredMinor` est
 * strictement inférieur au Prix_Plancher de l'article ; sinon `allowed`
 * (validation autorisée sans Demande_Autorisation_Reduction).
 */
export function checkNegotiatedPrice(
  p: PriceTriplet,
  enteredMinor: number,
): PriceCheck {
  return enteredMinor < p.floorMinor ? 'blocked_below_floor' : 'allowed';
}
