// Demande_Autorisation_Reduction — persistance locale et décision (couche Data).
//
// Feature: mobile-expo-rewrite — Phase « politique de prix négocié », tâche 21.2.
// Requirements:
//   - 11.6 : WHEN une vente est bloquée pour un prix sous le Prix_Plancher, afficher un bouton de
//            Demande_Autorisation_Reduction adressée au Role_Patron. Côté Data, cela se traduit par
//            la création d'une demande `pending` ({@link PriceAuthorizationService.requestReduction}).
//   - 11.7 : WHEN une demande est accordée par le Role_Patron, autoriser la validation au prix
//            négocié sous le Prix_Plancher (statut `granted`).
//   - 11.8 : IF une demande est refusée par le Role_Patron, maintenir le blocage, conserver le prix
//            saisi, et indiquer le refus (statut `refused`).
//   - 11.9 : WHILE une demande est en attente, y compris hors réseau, maintenir le blocage de cette
//            ligne sans empêcher l'enregistrement local ni la validation des autres lignes.
//
// Offline-first (Req. 11.9) : la `PriceAuthorizationRequest` est persistée PUREMENT en local
//   (table `price_authorization_request`). Aucune I/O réseau ; aucune entrée File_Sync n'est
//   requise pour ce flux de dérogation (la décision est locale, prise par le Role_Patron présent).
//
// Isolation multi-tenant (Req. 7.1) : le triplet de prix de l'article est lu filtré par
//   `tenant_id` ET `store_id` ; la demande porte le double contexte actif et n'est lisible/décidable
//   que dans ce contexte.
//
// Autorisation (Req. 11.7, 11.8) : seule la décision (accord/refus) est réservée au Role_Patron
//   (Propriétaire / Super Admin), via la décision pure {@link decidePriceReduction} ; la création
//   d'une demande est ouverte au vendeur bloqué (c'est l'action « demander » du bouton — Req. 11.6).
//
// Sécurité SQL (Req. 3.7) : toutes les valeurs sont liées via des placeholders `?`.

import {
  decidePriceReduction,
  requestPriceReduction,
  type AuthorizationStatus,
  type PriceAuthorizationRequest,
} from '../domain/price-authorization';
import type { PriceTriplet } from '../domain/price-policy';
import type { Role } from '../domain/rbac';
import type { LocalDatabase, SqlRow, Transaction } from './local-database';
import type { IdFactory, TenantContext, TenantScoped } from './repository';
import { PRODUCT_TABLE } from './sale-service';

/** Nom de la table des demandes d'autorisation (migration `0014_price_authorization_request`). */
export const PRICE_AUTHORIZATION_REQUEST_TABLE = 'price_authorization_request';

/** Message FR : article introuvable dans le magasin actif (isolation / inconnu). */
export const PRICE_AUTH_UNKNOWN_PRODUCT_MESSAGE =
  "L'article référencé est introuvable dans le magasin actif.";

/** Message FR : demande d'autorisation introuvable dans le contexte actif. */
export const PRICE_AUTH_REQUEST_NOT_FOUND_MESSAGE =
  "La demande d'autorisation est introuvable dans le magasin actif.";

/**
 * Demande d'autorisation telle que persistée : forme métier (`PriceAuthorizationRequest`) + double
 * contexte d'isolation (`tenant_id` ET `store_id`) + horodatages.
 */
export interface StoredPriceAuthorizationRequest
  extends PriceAuthorizationRequest,
    TenantScoped {
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** Entrée de création d'une Demande_Autorisation_Reduction (Req. 11.6). */
export interface RequestReductionInput {
  /** Article concerné (sert à charger le Prix_Plancher, isolé par contexte). */
  readonly productId: string;
  /** Référence de la ligne de vente bloquée. */
  readonly saleLineRef: string;
  /** Prix négocié demandé, en unités mineures entières (doit être < Prix_Plancher). */
  readonly requestedPriceMinor: number;
  /** Identifiant explicite (sinon attribué par la fabrique). */
  readonly id?: string;
}

/** Résultat de {@link PriceAuthorizationService.requestReduction}. */
export type RequestReductionOutcome =
  | { readonly ok: true; readonly request: StoredPriceAuthorizationRequest }
  | {
      readonly ok: false;
      readonly reason: 'unknown_product' | 'not_below_floor';
      readonly message: string;
    };

/** Résultat de {@link PriceAuthorizationService.decide}. */
export type DecideReductionOutcome =
  | { readonly ok: true; readonly request: StoredPriceAuthorizationRequest }
  | {
      readonly ok: false;
      readonly reason: 'not_found' | 'forbidden' | 'not_pending';
      readonly message: string;
    };

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Horloge par défaut (epoch ms). */
const defaultNow = (): number => Date.now();

/** Options de construction du service de demandes d'autorisation de réduction. */
export interface PriceAuthorizationServiceOptions {
  readonly db: LocalDatabase;
  readonly idFactory?: IdFactory;
  readonly now?: () => number;
}

/**
 * Service de Demande_Autorisation_Reduction (Req. 11.6 → 11.9).
 *
 * Offline-first : crée, lit et décide des dérogations de prix sous le Prix_Plancher, purement en
 * local. La décision (accord/refus) est réservée au Role_Patron.
 */
export class PriceAuthorizationService {
  private readonly db: LocalDatabase;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: PriceAuthorizationServiceOptions) {
    this.db = options.db;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? defaultNow;
  }

  /**
   * Crée une Demande_Autorisation_Reduction `pending` pour une ligne bloquée (Req. 11.6).
   *
   * Charge le triplet de prix de l'article (isolé par contexte) puis applique la décision pure
   * {@link requestPriceReduction} : si le prix demandé n'est pas strictement inférieur au
   * Prix_Plancher, aucune demande n'est créée (`not_below_floor`). Sinon la demande est persistée
   * localement, en attente de décision du Role_Patron (offline — Req. 11.9).
   */
  async requestReduction(
    ctx: TenantContext,
    input: RequestReductionInput,
  ): Promise<RequestReductionOutcome> {
    return this.db.transaction(async (tx) => {
      const triplet = await this.loadPriceTriplet(tx, ctx, input.productId);
      if (triplet === null) {
        return {
          ok: false,
          reason: 'unknown_product',
          message: PRICE_AUTH_UNKNOWN_PRODUCT_MESSAGE,
        };
      }

      const id = input.id ?? this.idFactory();
      const decision = requestPriceReduction(
        triplet,
        input.requestedPriceMinor,
        input.saleLineRef,
        id,
      );
      if (!decision.ok) {
        return { ok: false, reason: 'not_below_floor', message: decision.message };
      }

      const at = this.now();
      const stored: StoredPriceAuthorizationRequest = {
        ...decision.request,
        tenantId: ctx.tenantId,
        storeId: ctx.storeId,
        createdAt: at,
        updatedAt: at,
      };
      await insertRequest(tx, stored);
      return { ok: true, request: stored };
    });
  }

  /**
   * Décide d'une Demande_Autorisation_Reduction — **réservé au Role_Patron** (Req. 11.7, 11.8).
   *
   * Charge la demande (isolée par contexte) puis applique la décision pure
   * {@link decidePriceReduction} :
   *  - accord → statut `granted` (la ligne pourra être validée au prix négocié — Req. 11.7) ;
   *  - refus  → statut `refused` (blocage maintenu, prix conservé — Req. 11.8).
   *
   * Si l'utilisateur n'a pas le Role_Patron, aucun état n'est modifié (`forbidden`). Si la demande
   * est introuvable (`not_found`) ou n'est plus en attente (`not_pending`), aucune écriture.
   *
   * @param ctx        Contexte d'isolation actif (tenant + magasin).
   * @param patronRoles Rôles du décideur pour le magasin actif (garde Role_Patron).
   * @param requestId  Identifiant de la demande.
   * @param granted    `true` pour accorder, `false` pour refuser.
   */
  async decide(
    ctx: TenantContext,
    patronRoles: readonly Role[],
    requestId: string,
    granted: boolean,
  ): Promise<DecideReductionOutcome> {
    return this.db.transaction(async (tx) => {
      const existing = await loadRequest(tx, ctx, requestId);
      if (existing === null) {
        return { ok: false, reason: 'not_found', message: PRICE_AUTH_REQUEST_NOT_FOUND_MESSAGE };
      }

      const decision = decidePriceReduction(existing, granted, patronRoles);
      if (!decision.ok) {
        return { ok: false, reason: decision.reason, message: decision.message };
      }

      const at = this.now();
      const updated: StoredPriceAuthorizationRequest = {
        ...existing,
        status: decision.request.status,
        updatedAt: at,
      };
      await updateRequestStatus(tx, ctx, requestId, decision.request.status, at);
      return { ok: true, request: updated };
    });
  }

  /** Récupère une demande du contexte actif, ou `null` si absente/hors contexte. */
  async findRequest(
    ctx: TenantContext,
    id: string,
  ): Promise<StoredPriceAuthorizationRequest | null> {
    return this.db.transaction((tx) => loadRequest(tx, ctx, id));
  }

  /**
   * Liste les demandes du contexte actif, plus récentes d'abord. Filtrable par statut (p. ex.
   * `pending` pour les demandes en attente — Req. 11.9).
   */
  async listRequests(
    ctx: TenantContext,
    status?: AuthorizationStatus,
  ): Promise<StoredPriceAuthorizationRequest[]> {
    const rows = await this.db.transaction((tx) =>
      status === undefined
        ? tx.all<SqlRow>({
            sql: `SELECT * FROM ${PRICE_AUTHORIZATION_REQUEST_TABLE}
                  WHERE tenant_id = ? AND store_id = ?
                  ORDER BY created_at DESC, id ASC`,
            params: [ctx.tenantId, ctx.storeId],
          })
        : tx.all<SqlRow>({
            sql: `SELECT * FROM ${PRICE_AUTHORIZATION_REQUEST_TABLE}
                  WHERE tenant_id = ? AND store_id = ? AND status = ?
                  ORDER BY created_at DESC, id ASC`,
            params: [ctx.tenantId, ctx.storeId, status],
          }),
    );
    return rows.map(fromRequestRow);
  }

  /**
   * Charge le triplet de prix d'un article, filtré par le contexte actif (isolation — Req. 7.1).
   * @returns le triplet, ou `null` si l'article n'existe pas dans le magasin actif.
   */
  private async loadPriceTriplet(
    tx: Transaction,
    ctx: TenantContext,
    productId: string,
  ): Promise<PriceTriplet | null> {
    const row = await tx.get<SqlRow>({
      sql: `SELECT cost_minor, floor_minor, initial_minor, currency FROM ${PRODUCT_TABLE}
            WHERE id = ? AND tenant_id = ? AND store_id = ?`,
      params: [productId, ctx.tenantId, ctx.storeId],
    });
    if (row === null) {
      return null;
    }
    return {
      costMinor: Number(row['cost_minor']),
      floorMinor: Number(row['floor_minor']),
      initialMinor: Number(row['initial_minor']),
      currency: String(row['currency']),
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Sérialisation / écritures paramétrées (Req. 3.7)
// ---------------------------------------------------------------------------------------------

/** Reconstruit une demande depuis une ligne SQL. */
function fromRequestRow(row: SqlRow): StoredPriceAuthorizationRequest {
  return {
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    saleLineRef: String(row['sale_line_ref']),
    requestedPriceMinor: Number(row['requested_price_minor']),
    status: String(row['status']) as AuthorizationStatus,
    createdAt: Number(row['created_at']),
    updatedAt: Number(row['updated_at']),
  };
}

/** Charge une demande du contexte actif (isolation double niveau — Req. 7.1). */
async function loadRequest(
  tx: Transaction,
  ctx: TenantContext,
  id: string,
): Promise<StoredPriceAuthorizationRequest | null> {
  const row = await tx.get<SqlRow>({
    sql: `SELECT * FROM ${PRICE_AUTHORIZATION_REQUEST_TABLE}
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [id, ctx.tenantId, ctx.storeId],
  });
  return row ? fromRequestRow(row) : null;
}

/** Insère une demande d'autorisation (toutes valeurs liées en paramètres — Req. 3.7). */
async function insertRequest(
  tx: Transaction,
  request: StoredPriceAuthorizationRequest,
): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${PRICE_AUTHORIZATION_REQUEST_TABLE}
            (id, tenant_id, store_id, sale_line_ref, requested_price_minor, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      request.id,
      request.tenantId,
      request.storeId,
      request.saleLineRef,
      request.requestedPriceMinor,
      request.status,
      request.createdAt,
      request.updatedAt,
    ],
  });
}

/**
 * Met à jour le statut d'une demande pour le contexte actif (Req. 11.7, 11.8). Filtré par le double
 * contexte (Req. 7.1). Toutes les valeurs sont liées en paramètres (Req. 3.7).
 */
async function updateRequestStatus(
  tx: Transaction,
  ctx: TenantContext,
  id: string,
  status: AuthorizationStatus,
  at: number,
): Promise<void> {
  await tx.run({
    sql: `UPDATE ${PRICE_AUTHORIZATION_REQUEST_TABLE}
          SET status = ?, updated_at = ?
          WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    params: [status, at, id, ctx.tenantId, ctx.storeId],
  });
}
