/**
 * Demande_Autorisation_Reduction — logique de domaine pure (sans I/O).
 *
 * Lorsqu'un prix saisi pour un article est strictement inférieur au Prix_Plancher, la validation
 * de la vente **pour cet article** est bloquée (Req. 11.4, déjà décidé par
 * {@link checkNegotiatedPrice}). Ce module gère le cycle de la dérogation contrôlée :
 *
 *  - Req. 11.6 : sur blocage, une **Demande_Autorisation_Reduction** adressée au Role_Patron peut
 *    être créée ({@link requestPriceReduction}) — c'est l'état métier qui sous-tend l'affichage du
 *    bouton de demande côté présentation.
 *  - Req. 11.7 : une demande **accordée** par le Role_Patron autorise la validation au prix négocié
 *    sous le Prix_Plancher (statut de ligne → `authorized`).
 *  - Req. 11.8 : une demande **refusée** maintient le blocage, **conserve le prix saisi**, et
 *    indique le refus (statut de ligne → `refused`).
 *  - Req. 11.9 : tant qu'une demande est **en attente** (y compris hors ligne), la ligne reste
 *    bloquée **sans empêcher** l'enregistrement local ni la validation des autres lignes
 *    ({@link partitionNegotiatedDraft}).
 *
 * Ce module se contente de **décider** et de **transitionner** des états ; la persistance locale de
 * la `PriceAuthorizationRequest` et l'intégration au flux de vente relèvent de la couche Data
 * (`data/price-authorization-service.ts`, `data/sale-service.ts`). L'autorisation Role_Patron est
 * évaluée à partir des rôles persistés localement, donc applicable hors ligne.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 11.6, 11.7, 11.8, 11.9
 */

import { isRolePatron } from './multi-store';
import { checkNegotiatedPrice, resolveUnitPriceMinor, type PriceTriplet } from './price-policy';
import { type Role } from './rbac';
import { type NegotiationStatus, type SaleLineDraft } from './sale';

/**
 * Statut d'une Demande_Autorisation_Reduction (design.md § Data Models —
 * `PriceAuthorizationRequest`).
 *
 *  - `pending` : adressée au Role_Patron, en attente de décision (Req. 11.6, 11.9) ;
 *  - `granted` : accordée par le Role_Patron (Req. 11.7) ;
 *  - `refused` : refusée par le Role_Patron (Req. 11.8).
 */
export type AuthorizationStatus = 'pending' | 'granted' | 'refused';

/**
 * Demande d'autorisation de réduction (forme métier pure ; le double contexte tenant/magasin est
 * porté côté Data). Conforme à `PriceAuthorizationRequest` (design.md § Data Models).
 */
export interface PriceAuthorizationRequest {
  readonly id: string;
  /** Référence de la ligne de vente concernée (identifiant local de ligne). */
  readonly saleLineRef: string;
  /** Prix négocié demandé, en unités mineures entières (inférieur au Prix_Plancher). */
  readonly requestedPriceMinor: number;
  /** Statut courant de la demande. */
  readonly status: AuthorizationStatus;
}

/**
 * État de négociation **affichable** d'une ligne, combinant le contrôle de plancher
 * ({@link checkNegotiatedPrice}) et le statut de la Demande_Autorisation_Reduction.
 */
export interface NegotiatedLineState {
  /** La ligne peut-elle être validée en l'état (≥ Prix_Plancher, ou dérogation accordée) ? */
  readonly sellable: boolean;
  /** Statut de négociation résultant à porter sur la `SaleLine`. */
  readonly negotiationStatus: NegotiationStatus;
  /** Faut-il afficher le bouton de Demande_Autorisation_Reduction au Role_Patron (Req. 11.6) ? */
  readonly showAuthorizationRequestButton: boolean;
  /** Le refus d'une demande doit-il être indiqué (Req. 11.8) ? */
  readonly refusalIndicated: boolean;
  /** Invite en français décrivant l'état de blocage (le cas échéant). */
  readonly message?: string;
}

/** Invite FR : prix sous le Prix_Plancher, une demande d'autorisation est requise (Req. 11.6). */
export const BLOCKED_BELOW_FLOOR_MESSAGE_FR =
  'Prix sous le Prix plancher : une autorisation du responsable est requise pour valider cette ligne.';

/** Invite FR : demande en attente de décision du Role_Patron (Req. 11.9). */
export const PENDING_AUTHORIZATION_MESSAGE_FR =
  'Demande d’autorisation en attente : cette ligne reste bloquée tant que le responsable n’a pas décidé.';

/** Invite FR : demande refusée — blocage maintenu, prix conservé (Req. 11.8). */
export const REFUSED_AUTHORIZATION_MESSAGE_FR =
  'Réduction refusée par le responsable : le prix saisi est conservé et la validation de cette ligne reste bloquée.';

/** Message FR : seul le Role_Patron peut décider d'une Demande_Autorisation_Reduction. */
export const NOT_PATRON_AUTHORIZATION_MESSAGE_FR =
  'Seul le responsable (Propriétaire) peut accorder ou refuser une réduction sous le Prix plancher.';

/**
 * Statut de ligne `SaleLine.negotiationStatus` correspondant au statut d'une demande (mapping
 * total et déterministe).
 */
export function negotiationStatusForAuthorization(
  status: AuthorizationStatus,
): NegotiationStatus {
  switch (status) {
    case 'pending':
      return 'pending_authorization';
    case 'granted':
      return 'authorized';
    case 'refused':
      return 'refused';
  }
}

/**
 * Évalue l'état de négociation **affichable** d'une ligne (Req. 11.4 → 11.9).
 *
 * Règles :
 *  - prix ≥ Prix_Plancher → `allowed` : ligne validable, statut `none`, aucun bouton, aucun refus
 *    (Req. 11.5) — le statut de négociation passé est ignoré car aucune dérogation n'est requise ;
 *  - prix < Prix_Plancher (Req. 11.4) selon le statut de la demande :
 *    - `authorized` → validable au prix négocié (Req. 11.7) ;
 *    - `pending_authorization` → bloquée, en attente (Req. 11.9), pas de nouveau bouton ;
 *    - `refused` → bloquée, refus indiqué, prix conservé (Req. 11.8) ;
 *    - `none` → bloquée, bouton de Demande_Autorisation_Reduction affiché (Req. 11.6).
 *
 * @param triplet     Triplet de prix de l'article (porte le Prix_Plancher).
 * @param enteredMinor Prix saisi en unités mineures.
 * @param status      Statut de négociation courant de la ligne (défaut `none`).
 */
export function evaluateNegotiatedLine(
  triplet: PriceTriplet,
  enteredMinor: number,
  status: NegotiationStatus = 'none',
): NegotiatedLineState {
  if (checkNegotiatedPrice(triplet, enteredMinor) === 'allowed') {
    return {
      sellable: true,
      negotiationStatus: 'none',
      showAuthorizationRequestButton: false,
      refusalIndicated: false,
    };
  }

  // Bloqué sous le Prix_Plancher (Req. 11.4).
  switch (status) {
    case 'authorized':
      return {
        sellable: true,
        negotiationStatus: 'authorized',
        showAuthorizationRequestButton: false,
        refusalIndicated: false,
      };
    case 'pending_authorization':
      return {
        sellable: false,
        negotiationStatus: 'pending_authorization',
        showAuthorizationRequestButton: false,
        refusalIndicated: false,
        message: PENDING_AUTHORIZATION_MESSAGE_FR,
      };
    case 'refused':
      return {
        sellable: false,
        negotiationStatus: 'refused',
        showAuthorizationRequestButton: false,
        refusalIndicated: true,
        message: REFUSED_AUTHORIZATION_MESSAGE_FR,
      };
    case 'none':
    default:
      return {
        sellable: false,
        negotiationStatus: 'none',
        showAuthorizationRequestButton: true,
        refusalIndicated: false,
        message: BLOCKED_BELOW_FLOOR_MESSAGE_FR,
      };
  }
}

/** Résultat de la création d'une Demande_Autorisation_Reduction. */
export type RequestReductionResult =
  | { readonly ok: true; readonly request: PriceAuthorizationRequest }
  | { readonly ok: false; readonly reason: 'not_below_floor'; readonly message: string };

/**
 * Crée une Demande_Autorisation_Reduction (statut `pending`) pour une ligne bloquée (Req. 11.6).
 *
 * Une demande n'a de sens **que** si le prix saisi est strictement inférieur au Prix_Plancher
 * (sinon la validation est déjà autorisée — Req. 11.5) : dans ce cas le résultat est
 * `not_below_floor` et **aucune demande** n'est produite.
 *
 * @param triplet      Triplet de prix de l'article.
 * @param enteredMinor Prix négocié saisi (en unités mineures).
 * @param saleLineRef  Référence de la ligne de vente concernée.
 * @param id           Identifiant de la demande.
 */
export function requestPriceReduction(
  triplet: PriceTriplet,
  enteredMinor: number,
  saleLineRef: string,
  id: string,
): RequestReductionResult {
  if (checkNegotiatedPrice(triplet, enteredMinor) === 'allowed') {
    return {
      ok: false,
      reason: 'not_below_floor',
      message:
        'Le prix saisi est supérieur ou égal au Prix plancher : aucune autorisation n’est nécessaire.',
    };
  }
  return {
    ok: true,
    request: { id, saleLineRef, requestedPriceMinor: enteredMinor, status: 'pending' },
  };
}

/** Résultat de la décision (accord/refus) d'une Demande_Autorisation_Reduction. */
export type DecideReductionResult =
  | {
      readonly ok: true;
      readonly request: PriceAuthorizationRequest;
      /** Statut de négociation résultant à porter sur la ligne (`authorized` ou `refused`). */
      readonly negotiationStatus: NegotiationStatus;
    }
  | {
      readonly ok: false;
      readonly reason: 'forbidden' | 'not_pending';
      readonly message: string;
    };

/**
 * Décide d'une Demande_Autorisation_Reduction — **réservé au Role_Patron** (Req. 11.7, 11.8).
 *
 * Refus par défaut : si `patronRoles` ne confère pas le Role_Patron (Propriétaire / Super Admin),
 * la décision est `forbidden` et **aucun état n'est modifié**. Si la demande n'est pas/plus en
 * attente, le résultat est `not_pending` (aucune transition).
 *
 * - accord (`granted`) → la ligne devient validable au prix négocié (statut `authorized`) ;
 * - refus  (`refused`) → la ligne reste bloquée, prix conservé, refus indiqué (statut `refused`).
 *
 * @param request    Demande à décider (doit être `pending`).
 * @param granted    `true` pour accorder, `false` pour refuser.
 * @param patronRoles Rôles de l'utilisateur décideur pour le magasin actif.
 */
export function decidePriceReduction(
  request: PriceAuthorizationRequest,
  granted: boolean,
  patronRoles: readonly Role[],
): DecideReductionResult {
  if (!isRolePatron(patronRoles)) {
    return { ok: false, reason: 'forbidden', message: NOT_PATRON_AUTHORIZATION_MESSAGE_FR };
  }
  if (request.status !== 'pending') {
    return {
      ok: false,
      reason: 'not_pending',
      message: 'La demande a déjà été traitée.',
    };
  }
  const status: AuthorizationStatus = granted ? 'granted' : 'refused';
  return {
    ok: true,
    request: { ...request, status },
    negotiationStatus: negotiationStatusForAuthorization(status),
  };
}

/** Une ligne bloquée d'un brouillon, avec son état de négociation (Req. 11.9). */
export interface BlockedDraftLine {
  /** Position de la ligne dans le brouillon (référence stable au sein du brouillon). */
  readonly index: number;
  readonly productId: string;
  readonly state: NegotiatedLineState;
}

/**
 * Partition d'un brouillon de vente entre lignes **validables maintenant** et lignes **bloquées**
 * (Req. 11.9).
 */
export interface DraftPartition {
  /** Lignes validables (≥ Prix_Plancher ou dérogation accordée) — à enregistrer/valider. */
  readonly validatable: SaleLineDraft[];
  /** Lignes bloquées (sous le Prix_Plancher sans accord) — n'empêchent pas les autres. */
  readonly blocked: BlockedDraftLine[];
}

/**
 * Sépare les lignes d'un brouillon en lignes validables et lignes bloquées (Req. 11.9).
 *
 * Une ligne sous le Prix_Plancher sans dérogation accordée (`none` / `pending_authorization` /
 * `refused`) est **bloquée** : elle est retirée du sous-ensemble validable mais **n'empêche pas**
 * l'enregistrement local ni la validation des autres lignes. Une ligne validable conserve le
 * statut de négociation requis (`authorized` pour une dérogation accordée, sinon `none`).
 *
 * Une ligne dont l'article est introuvable dans `priceByProductId` (autre magasin / inconnu) est
 * laissée dans le sous-ensemble validable : la construction de vente la rejettera de façon
 * homogène (`unknown_product`), ce qui n'est pas un blocage de négociation.
 *
 * Fonction **pure** : aucune mutation des entrées.
 *
 * @param lines            Lignes du brouillon (ordre préservé).
 * @param priceByProductId Triplets de prix par identifiant d'article (contexte actif).
 */
export function partitionNegotiatedDraft(
  lines: readonly SaleLineDraft[],
  priceByProductId: ReadonlyMap<string, PriceTriplet>,
): DraftPartition {
  const validatable: SaleLineDraft[] = [];
  const blocked: BlockedDraftLine[] = [];

  lines.forEach((line, index) => {
    const triplet = priceByProductId.get(line.productId);
    if (triplet === undefined) {
      // Article inconnu : laissé à la construction de vente (unknown_product), pas un blocage.
      validatable.push(line);
      return;
    }

    const enteredMinor = resolveUnitPriceMinor(triplet, line.unitPriceMinor);
    const state = evaluateNegotiatedLine(triplet, enteredMinor, line.negotiationStatus ?? 'none');

    if (state.sellable) {
      validatable.push({ ...line, negotiationStatus: state.negotiationStatus });
    } else {
      blocked.push({ index, productId: line.productId, state });
    }
  });

  return { validatable, blocked };
}
