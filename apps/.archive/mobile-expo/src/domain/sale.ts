/**
 * Vente — modèle de domaine pur (sans I/O) et construction d'une vente validée.
 *
 * Conforme à `Sale` / `SaleLine` (design.md § Data Models). Tous les montants sont
 * exprimés en **unités mineures entières** + code devise ISO 4217 (jamais de flottant,
 * Req. 10.4, 10.5). Le prix unitaire par défaut d'une ligne est le **Prix_Initial** de
 * l'article (Req. 10.3, via la politique de prix négocié — {@link resolveUnitPriceMinor}).
 *
 * Ce module se limite à **valider** et **construire** une vente à partir d'un brouillon
 * (saisi au toucher ou produit par la voix — la couture `source`). La persistance locale,
 * le décrément du stock du magasin actif (Req. 10.6) et l'enfilage File_Sync (Req. 10.3)
 * relèvent de la couche Data (`SaleService`). Le blocage d'un prix sous le Prix_Plancher et
 * la Demande_Autorisation_Reduction relèvent de la politique de prix négocié (tâche 21) ; la
 * gestion du stock insuffisant + alerte relève de la tâche 13.2 (Req. 10.9).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6
 */

import { isValidAmount, isValidIso4217 } from './money';
import { resolveUnitPriceMinor, type PriceTriplet } from './price-policy';

/** Quantité minimale d'une ligne de vente (entier strictement positif). */
export const MIN_SALE_QTY = 1;

/**
 * Quantité maximale d'une ligne de vente (entier). Aligné sur la borne de quantité
 * d'approvisionnement (Req. 13.4) pour rester cohérent ; le total reste par ailleurs borné
 * par {@link isValidAmount} (≤ 999 999 999 999).
 */
export const MAX_SALE_QTY = 999_999;

/**
 * Statut de négociation d'une ligne de vente (design.md § Data Models — `SaleLine`).
 *
 * Pour la création/confirmation de vente standard (tâche 13.1), le statut est `none`
 * (prix ≥ Prix_Plancher ou Prix_Initial par défaut). Les transitions
 * `pending_authorization` / `authorized` / `refused` relèvent de la tâche 21.2.
 */
export type NegotiationStatus =
  | 'none'
  | 'pending_authorization'
  | 'authorized'
  | 'refused';

/** Ligne de vente (forme métier pure). */
export interface SaleLine {
  readonly productId: string;
  /** Quantité vendue (entier ≥ 1). */
  readonly qty: number;
  /** Prix unitaire appliqué, en unités mineures entières (défaut : Prix_Initial). */
  readonly unitPriceMinor: number;
  /** Statut de négociation (défaut `none` pour une vente standard). */
  readonly negotiationStatus: NegotiationStatus;
}

/** Vente (forme métier pure ; le double contexte tenant/magasin est porté côté Data). */
export interface Sale {
  readonly id: string;
  /** Horodatage de création (epoch ms). */
  readonly createdAt: number;
  readonly lines: readonly SaleLine[];
  /** Montant total en unités mineures entières (somme des qty × prix unitaire). */
  readonly totalMinor: number;
  /** Code devise ISO 4217 (unique pour toute la vente). */
  readonly currency: string;
}

/** Origine de la saisie d'une vente : tactile (POS) ou vocale (Voice_Gatekeeper). */
export type SaleSource = 'touch' | 'voice';

/** Ligne d'un brouillon de vente (saisie brute, avant validation). */
export interface SaleLineDraft {
  readonly productId: string;
  readonly qty: number;
  /**
   * Prix négocié saisi en unités mineures, ou `null`/`undefined` pour appliquer le
   * Prix_Initial de l'article par défaut (Req. 10.3).
   */
  readonly unitPriceMinor?: number | null;
  /**
   * Statut de négociation porté par la ligne (défaut `none`). Pour une vente standard
   * (tâche 13.1) il vaut `none`. La tâche 21.2 (Demande_Autorisation_Reduction) renseigne
   * `authorized` sur une ligne dont la réduction sous le Prix_Plancher a été **accordée** par
   * le Role_Patron, afin que la ligne validée porte ce statut. Les lignes `none`/`refused`/
   * `pending_authorization` sous le Prix_Plancher sont **filtrées en amont** de {@link buildSale}
   * (cf. `domain/price-authorization.ts`) ; `buildSale` n'effectue aucun contrôle de plancher.
   */
  readonly negotiationStatus?: NegotiationStatus;
}

/**
 * Brouillon de vente. Produit par la saisie tactile (POS) **ou** par la voix
 * (Voice_Gatekeeper, tâche 24) : la couture `source` rend les deux chemins équivalents
 * (Req. 10.1, 10.2). Non persisté tant qu'il n'est pas confirmé.
 */
export interface SaleDraft {
  /** Identifiant local optionnel (sinon attribué à la confirmation). */
  readonly id?: string;
  /** Origine de la saisie (tactile ou vocale). */
  readonly source: SaleSource;
  readonly lines: readonly SaleLineDraft[];
}

/** Causes possibles de rejet de la construction d'une vente. */
export type SaleBuildError =
  | 'empty_sale'
  | 'unknown_product'
  | 'invalid_qty'
  | 'invalid_unit_price'
  | 'invalid_currency'
  | 'mixed_currency'
  | 'invalid_total';

/** Libellés français des erreurs de construction de vente. */
export const SALE_BUILD_MESSAGES_FR: Readonly<Record<SaleBuildError, string>> = {
  empty_sale: 'La vente doit comporter au moins une ligne.',
  unknown_product: "L'article référencé est introuvable dans le magasin actif.",
  invalid_qty: `La quantité doit être un entier compris entre ${MIN_SALE_QTY} et ${MAX_SALE_QTY}.`,
  invalid_unit_price:
    'Le prix unitaire doit être un entier en unités mineures entre 1 et 999 999 999 999.',
  invalid_currency: 'Le code devise est absent ou non conforme à la norme ISO 4217.',
  mixed_currency: 'Toutes les lignes de la vente doivent partager la même devise.',
  invalid_total:
    'Le montant total doit être un entier en unités mineures entre 1 et 999 999 999 999.',
};

/** Résultat de la construction d'une vente validée. */
export type SaleBuildResult =
  | { readonly ok: true; readonly sale: Sale }
  | {
      readonly ok: false;
      readonly error: SaleBuildError;
      readonly message: string;
      /** Article fautif le cas échéant (article inconnu, quantité/prix invalide). */
      readonly productId?: string;
    };

/** Options de construction d'une vente (injectables pour des tests déterministes). */
export interface BuildSaleOptions {
  /** Horloge (epoch ms). Défaut : `Date.now`. */
  readonly now?: () => number;
  /** Fabrique d'identifiant de vente (utilisée si le brouillon n'en fournit pas). */
  readonly idFactory?: () => string;
}

function buildError(
  error: SaleBuildError,
  productId?: string,
): { ok: false; error: SaleBuildError; message: string; productId?: string } {
  return productId === undefined
    ? { ok: false, error, message: SALE_BUILD_MESSAGES_FR[error] }
    : { ok: false, error, message: SALE_BUILD_MESSAGES_FR[error], productId };
}

/**
 * Construit une vente validée à partir d'un brouillon et du catalogue de prix des articles
 * concernés (triplets de prix du magasin actif).
 *
 * Règles (Req. 10.3, 10.4, 10.5, 10.6) :
 *  - au moins une ligne (sinon `empty_sale`) ;
 *  - chaque ligne référence un article présent dans `priceByProductId` (sinon
 *    `unknown_product`) ;
 *  - quantité entière dans [{@link MIN_SALE_QTY}, {@link MAX_SALE_QTY}] (sinon `invalid_qty`) ;
 *  - prix unitaire = prix négocié fourni, sinon **Prix_Initial** par défaut ; il doit être un
 *    entier valide en unités mineures (sinon `invalid_unit_price`) ;
 *  - toutes les lignes partagent une **même** devise ISO 4217 valide (sinon `invalid_currency`
 *    / `mixed_currency`) ;
 *  - le total (somme des qty × prix unitaire) doit être un entier valide en unités mineures
 *    (sinon `invalid_total`).
 *
 * Aucune mutation : en cas de rejet, la première cause rencontrée est renvoyée.
 *
 * @param draft             Brouillon de vente (toucher ou voix).
 * @param priceByProductId  Triplets de prix des articles, par identifiant d'article.
 * @param options           Horloge et fabrique d'identifiant injectables.
 */
export function buildSale(
  draft: SaleDraft,
  priceByProductId: ReadonlyMap<string, PriceTriplet>,
  options: BuildSaleOptions = {},
): SaleBuildResult {
  if (draft.lines.length === 0) {
    return buildError('empty_sale');
  }

  const lines: SaleLine[] = [];
  let currency: string | null = null;
  let totalMinor = 0;

  for (const lineDraft of draft.lines) {
    const triplet = priceByProductId.get(lineDraft.productId);
    if (triplet === undefined) {
      return buildError('unknown_product', lineDraft.productId);
    }

    if (
      !Number.isInteger(lineDraft.qty) ||
      lineDraft.qty < MIN_SALE_QTY ||
      lineDraft.qty > MAX_SALE_QTY
    ) {
      return buildError('invalid_qty', lineDraft.productId);
    }

    if (!isValidIso4217(triplet.currency)) {
      return buildError('invalid_currency', lineDraft.productId);
    }
    if (currency === null) {
      currency = triplet.currency;
    } else if (currency !== triplet.currency) {
      return buildError('mixed_currency', lineDraft.productId);
    }

    // Prix par défaut = Prix_Initial (Req. 10.3) si aucun prix négocié n'est fourni.
    const unitPriceMinor = resolveUnitPriceMinor(triplet, lineDraft.unitPriceMinor);
    if (!isValidAmount(unitPriceMinor)) {
      return buildError('invalid_unit_price', lineDraft.productId);
    }

    totalMinor += unitPriceMinor * lineDraft.qty;

    lines.push({
      productId: lineDraft.productId,
      qty: lineDraft.qty,
      unitPriceMinor,
      negotiationStatus: lineDraft.negotiationStatus ?? 'none',
    });
  }

  if (currency === null || !isValidIso4217(currency)) {
    return buildError('invalid_currency');
  }
  if (!isValidAmount(totalMinor)) {
    return buildError('invalid_total');
  }

  const now = options.now ?? (() => Date.now());
  const idFactory = options.idFactory ?? defaultSaleId;
  const id =
    typeof draft.id === 'string' && draft.id.length > 0 ? draft.id : idFactory();

  return {
    ok: true,
    sale: {
      id,
      createdAt: now(),
      lines,
      totalMinor,
      currency,
    },
  };
}

/** Identifiant de vente par défaut (UUID si disponible, repli horodatage + aléa). */
function defaultSaleId(): string {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
