/**
 * Approvisionnement de stock — modèle de domaine pur et validation (sans I/O).
 *
 * Le magasinier enregistre un réapprovisionnement en précisant son **origine** :
 *  - un **import étranger** renseigne le Pays_Import (et interdit le Fournisseur) ;
 *  - un **achat local** renseigne le Fournisseur (et interdit le Pays_Import).
 * Exactement **un** des deux champs doit être renseigné (ou-exclusif — Req. 13.1, 13.2, 13.3).
 *
 * La quantité approvisionnée est un **entier dans 1..999 999** (Req. 13.4) et le coût unitaire
 * un **entier en unités mineures dans 1..99 999 999 999** (Req. 13.4 ; jamais de flottant,
 * conforme OHADA). Toute saisie invalide — origine absente, origine renseignée pour les deux
 * champs, quantité ou coût hors bornes — est **rejetée** en conservant les données saisies et en
 * nommant le **champ fautif en français** (Req. 13.6) ; la couche Data n'effectue alors aucune
 * modification de stock ni d'entrée File_Sync.
 *
 * Ce module ne contient **aucun** effet de bord : il valide et normalise une saisie. La
 * persistance isolée par tenant/magasin, l'incrément de stock et l'enfilage File_Sync sont
 * assurés par la couche Data (`data/supply-service.ts`).
 *
 * Conforme à `Supply` (design.md § Data Models) :
 *   origin: { type: 'import'; importCountry } | { type: 'local'; supplier }
 *
 * Property 35 (design.md) : *Pour toute saisie d'approvisionnement, elle est acceptée si et
 * seulement si exactement un des deux champs Pays_Import / Fournisseur est renseigné.*
 * Property 36 (design.md) : *... acceptée si et seulement si la quantité ∈ 1..999 999 et le coût
 * unitaire ∈ 1..99 999 999 999.* (Les tests de propriété nommés relèvent des tâches 23.2 et 23.3
 * et ne sont pas couverts ici.)
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 13.1, 13.2, 13.3, 13.4, 13.6
 */

import { isValidIso4217 } from './money';

/** Quantité minimale approvisionnable (entier strictement positif — Req. 13.4). */
export const SUPPLY_MIN_QTY = 1;

/** Quantité maximale approvisionnable (Req. 13.4). */
export const SUPPLY_MAX_QTY = 999_999;

/** Coût unitaire minimal en unités mineures (entier strictement positif — Req. 13.4). */
export const SUPPLY_MIN_UNIT_COST_MINOR = 1;

/** Coût unitaire maximal en unités mineures (Req. 13.4). */
export const SUPPLY_MAX_UNIT_COST_MINOR = 99_999_999_999;

/**
 * Origine d'un approvisionnement (union discriminée — design.md § Data Models).
 *
 * - `import` : import étranger, identifié par le Pays_Import.
 * - `local`  : achat local, identifié par le Fournisseur.
 */
export type SupplyOrigin =
  | { readonly type: 'import'; readonly importCountry: string }
  | { readonly type: 'local'; readonly supplier: string };

/**
 * Saisie brute d'un approvisionnement (avant validation). Les champs sont optionnels/non typés :
 * la validation détecte le champ manquant/invalide et le nomme en français (Req. 13.6).
 *
 * L'origine est exprimée par deux champs mutuellement exclusifs : exactement un des deux
 * (`importCountry` OU `supplier`) doit être renseigné (non vide après trim).
 */
export interface SupplyDraft {
  readonly id?: string | null;
  /** Article réapprovisionné (référence un `Product` du magasin actif). */
  readonly productId?: string | null;
  /** Quantité approvisionnée (entier 1..999 999). */
  readonly qty?: number | null;
  /** Coût unitaire en unités mineures entières (1..99 999 999 999). */
  readonly unitCostMinor?: number | null;
  /** Code devise ISO 4217 (3 lettres). */
  readonly currency?: string | null;
  /** Pays_Import — renseigné si et seulement si import étranger. */
  readonly importCountry?: string | null;
  /** Fournisseur — renseigné si et seulement si achat local. */
  readonly supplier?: string | null;
}

/** Champ d'un approvisionnement pouvant être signalé fautif à l'utilisateur (Req. 13.6). */
export type SupplyField = 'article' | 'origine' | 'quantité' | 'coût unitaire' | 'devise';

/** Saisie validée et normalisée, prête à être persistée par la couche Data. */
export interface ValidatedSupplyInput {
  readonly productId: string;
  readonly qty: number;
  readonly unitCostMinor: number;
  readonly currency: string;
  readonly origin: SupplyOrigin;
}

/** Résultat de validation d'une saisie d'approvisionnement (Property 35/36). */
export type SupplyValidation =
  | { readonly valid: true; readonly value: ValidatedSupplyInput }
  | {
      readonly valid: false;
      /** Champ fautif signalé à l'utilisateur. */
      readonly field: SupplyField;
      /** Message en français nommant le champ fautif (Req. 13.6). */
      readonly message: string;
    };

/** Message FR : l'article réapprovisionné est obligatoire. */
export const MISSING_PRODUCT_MESSAGE =
  "Le champ « article » est obligatoire pour enregistrer un approvisionnement.";

/** Message FR : aucune origine renseignée (ni Pays_Import ni Fournisseur — Req. 13.1). */
export const MISSING_ORIGIN_MESSAGE =
  "Renseignez soit le pays d'import, soit le fournisseur (l'un des deux est obligatoire).";

/** Message FR : les deux origines renseignées simultanément (interdit — Req. 13.1, 13.2, 13.3). */
export const AMBIGUOUS_ORIGIN_MESSAGE =
  "Renseignez le pays d'import OU le fournisseur, mais pas les deux à la fois.";

/** Message FR : quantité hors bornes (Req. 13.4). */
export const INVALID_QTY_MESSAGE =
  `La quantité doit être un entier compris entre ${SUPPLY_MIN_QTY} et ${SUPPLY_MAX_QTY}.`;

/** Message FR : coût unitaire hors bornes (Req. 13.4). */
export const INVALID_UNIT_COST_MESSAGE =
  `Le coût unitaire doit être un entier (unités mineures) compris entre ${SUPPLY_MIN_UNIT_COST_MINOR} et ${SUPPLY_MAX_UNIT_COST_MINOR}.`;

/** Message FR : devise non conforme à la norme ISO 4217. */
export const INVALID_CURRENCY_MESSAGE =
  "La devise doit être un code ISO 4217 valide (3 lettres, p. ex. « CDF »).";

/** Renvoie la chaîne `value` trimée, ou `''` si absente/non-chaîne. */
function trimmedOrEmpty(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Valide une quantité approvisionnée : entier dans 1..999 999 (jamais de flottant — Req. 13.4). */
export function isValidSupplyQty(n: unknown): n is number {
  return (
    typeof n === 'number' &&
    Number.isInteger(n) &&
    n >= SUPPLY_MIN_QTY &&
    n <= SUPPLY_MAX_QTY
  );
}

/** Valide un coût unitaire : entier en unités mineures dans 1..99 999 999 999 (Req. 13.4). */
export function isValidSupplyUnitCost(n: unknown): n is number {
  return (
    typeof n === 'number' &&
    Number.isInteger(n) &&
    n >= SUPPLY_MIN_UNIT_COST_MINOR &&
    n <= SUPPLY_MAX_UNIT_COST_MINOR
  );
}

/**
 * Valide une saisie d'approvisionnement (Property 35 + Property 36).
 *
 * Règles (refus = rejet sans persistance, données conservées par l'appelant — Req. 13.6) :
 *  1. **`article`** obligatoire (Req. 13.5 : l'incrément cible un article précis).
 *  2. **`origine`** : exactement **un** des deux champs Pays_Import / Fournisseur renseigné
 *     (ou-exclusif — Req. 13.1, 13.2, 13.3). Aucun → manquant ; les deux → ambigu.
 *  3. **`quantité`** : entier dans 1..999 999 (Req. 13.4).
 *  4. **`coût unitaire`** : entier en unités mineures dans 1..99 999 999 999 (Req. 13.4).
 *  5. **`devise`** : code ISO 4217 valide (cohérence OHADA, montants en unités mineures).
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne.
 *
 * @returns `{ valid: true, value }` avec l'origine normalisée (union discriminée) si et seulement
 * si toutes les règles sont satisfaites ; sinon `{ valid: false, field, message }` en français.
 */
export function validateSupplyInput(draft: SupplyDraft): SupplyValidation {
  const productId = trimmedOrEmpty(draft.productId);
  if (productId.length === 0) {
    return { valid: false, field: 'article', message: MISSING_PRODUCT_MESSAGE };
  }

  // Origine mutuellement exclusive (ou-exclusif strict — Req. 13.1, 13.2, 13.3).
  const importCountry = trimmedOrEmpty(draft.importCountry);
  const supplier = trimmedOrEmpty(draft.supplier);
  const hasImport = importCountry.length > 0;
  const hasSupplier = supplier.length > 0;
  if (!hasImport && !hasSupplier) {
    return { valid: false, field: 'origine', message: MISSING_ORIGIN_MESSAGE };
  }
  if (hasImport && hasSupplier) {
    return { valid: false, field: 'origine', message: AMBIGUOUS_ORIGIN_MESSAGE };
  }
  const origin: SupplyOrigin = hasImport
    ? { type: 'import', importCountry }
    : { type: 'local', supplier };

  // Bornes de quantité et de coût unitaire (entiers — Req. 13.4).
  if (!isValidSupplyQty(draft.qty)) {
    return { valid: false, field: 'quantité', message: INVALID_QTY_MESSAGE };
  }
  if (!isValidSupplyUnitCost(draft.unitCostMinor)) {
    return { valid: false, field: 'coût unitaire', message: INVALID_UNIT_COST_MESSAGE };
  }

  // Devise ISO 4217 (montants en unités mineures + code devise, jamais de flottant).
  const currency = trimmedOrEmpty(draft.currency);
  if (!isValidIso4217(currency)) {
    return { valid: false, field: 'devise', message: INVALID_CURRENCY_MESSAGE };
  }

  return {
    valid: true,
    value: { productId, qty: draft.qty, unitCostMinor: draft.unitCostMinor, currency, origin },
  };
}
