// Gestion des fiches clients (couche Data) — création/modification/consultation.
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 15.1.
// Requirements:
//   - 21.1 : WHEN nom non vide ≤ 100 caractères, persister la fiche dans Expo_SQLite et
//            l'afficher dans la liste des clients en < 1 s.
//   - 21.2 : IF nom vide ou > 100 caractères, rejeter l'enregistrement, conserver les
//            données saisies, afficher un message FR indiquant le champ invalide.
//   - 21.3 : WHEN consultation d'une fiche, afficher le solde de crédit dû en unités
//            mineures entières + code devise ISO 4217.
//
// Le service délègue :
//   - la VALIDATION du nom à la fonction de domaine pure `validateCustomerInput` (Req. 21.2) ;
//   - la PERSISTANCE isolée par tenant/magasin au dépôt générique `BaseRepository`, qui enfile
//     l'entrée File_Sync (`kind: 'customer'`) dans la MÊME transaction (local-write-first,
//     Req. 3.3/3.4) lorsqu'un `SyncEnqueuer` est câblé ;
//   - le CALCUL du solde dû à la fonction de domaine pure `customerBalanceDue` (Req. 21.3).
//
// Aucune écriture n'est effectuée tant que la validation n'est pas satisfaite : un rejet laisse
// l'état inchangé et les données saisies sont conservées par l'appelant (Req. 21.2).

import {
  customerBalanceDue,
  validateCustomerInput,
  type Customer,
  type CustomerCreditEntry,
  type CustomerDraft,
  type CustomerField,
} from '../domain/customer';
import type { Money } from '../domain/money';
import type { SqlBindValue, SqlRow } from './local-database';
import type {
  IdFactory,
  Repository,
  RepositoryDefinition,
  TenantContext,
} from './repository';

/**
 * Fiche client telle que persistée : forme métier (`Customer`) + double contexte
 * d'isolation (`tenant_id` ET `store_id`) exigé par le dépôt générique.
 */
export interface StoredCustomer extends Customer {
  readonly tenantId: string;
  readonly storeId: string;
}

/** Nom de la table des fiches clients (cohérent avec `schema.ts` / migration `0005_customer`). */
export const CUSTOMER_TABLE = 'customer';

/**
 * Définition de dépôt pour `StoredCustomer`. `syncKind: 'customer'` déclenche l'enfilage
 * de l'entrée File_Sync dans la transaction d'écriture (atomicité opération + File_Sync).
 * Toutes les valeurs sont liées en paramètres (jamais de concaténation — Req. 3.7).
 */
export const CUSTOMER_DEF: RepositoryDefinition<StoredCustomer> = {
  tableName: CUSTOMER_TABLE,
  syncKind: 'customer',
  idOf: (c) => c.id,
  toRow: (c): Readonly<Record<string, SqlBindValue>> => ({
    id: c.id,
    name: c.name,
    tenant_id: c.tenantId,
    store_id: c.storeId,
  }),
  fromRow: (row: SqlRow): StoredCustomer => ({
    id: String(row['id']),
    name: String(row['name']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

/** Résultat d'une création/modification de fiche client. */
export type CustomerMutationResult =
  | { readonly ok: true; readonly customer: StoredCustomer }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly field: CustomerField;
      readonly message: string;
    }
  | { readonly ok: false; readonly reason: 'not_found'; readonly message: string };

/** Message FR affiché lorsqu'une fiche à modifier est introuvable dans le contexte actif. */
export const CUSTOMER_NOT_FOUND_MESSAGE =
  "Aucune fiche client correspondante n'a été trouvée pour ce magasin.";

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Options de construction du service de gestion des clients. */
export interface CustomerServiceOptions {
  /** Dépôt isolé multi-tenant des fiches clients (enfile File_Sync `customer` si câblé). */
  readonly repository: Repository<StoredCustomer>;
  /** Fabrique d'identifiants (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
}

/**
 * Service de gestion des fiches clients (Req. 21.1, 21.2, 21.3).
 *
 * Offline-first : chaque opération valide la saisie (champ fautif nommé en FR), puis persiste
 * via le dépôt générique (écriture locale + entrée File_Sync dans une seule transaction). La
 * consultation du solde dû délègue au domaine pur (`customerBalanceDue`).
 */
export class CustomerService {
  private readonly repository: Repository<StoredCustomer>;
  private readonly idFactory: IdFactory;

  constructor(options: CustomerServiceOptions) {
    this.repository = options.repository;
    this.idFactory = options.idFactory ?? defaultIdFactory;
  }

  /**
   * Crée une fiche client (Req. 21.1, 21.2).
   *
   * @param ctx   Contexte d'isolation actif (tenant + magasin).
   * @param draft Saisie brute de la fiche.
   * @returns `ok: true` avec la fiche persistée ; sinon `validation` (champ fautif nommé).
   *          En cas de rejet, **aucune écriture** : les données saisies sont conservées.
   */
  async createCustomer(
    ctx: TenantContext,
    draft: CustomerDraft,
  ): Promise<CustomerMutationResult> {
    const validation = validateCustomerInput(draft);
    if (!validation.valid) {
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }

    const customer: StoredCustomer = {
      id: typeof draft.id === 'string' && draft.id.length > 0 ? draft.id : this.idFactory(),
      name: validation.value.name,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    };

    await this.repository.save(ctx, customer);
    return { ok: true, customer };
  }

  /**
   * Modifie une fiche client existante (Req. 21.1, 21.2).
   *
   * La fiche doit exister dans le contexte actif ; sinon `not_found` sans mutation. Le nom est
   * revalidé intégralement (mêmes règles que la création).
   */
  async updateCustomer(
    ctx: TenantContext,
    id: string,
    draft: CustomerDraft,
  ): Promise<CustomerMutationResult> {
    const existing = await this.repository.findById(ctx, id);
    if (existing === null) {
      return { ok: false, reason: 'not_found', message: CUSTOMER_NOT_FOUND_MESSAGE };
    }

    const validation = validateCustomerInput(draft);
    if (!validation.valid) {
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }

    const customer: StoredCustomer = {
      id: existing.id,
      name: validation.value.name,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    };

    await this.repository.save(ctx, customer);
    return { ok: true, customer };
  }

  /** Liste les fiches clients du contexte actif (isolation tenant + magasin, Req. 21.1). */
  async listCustomers(ctx: TenantContext): Promise<StoredCustomer[]> {
    return this.repository.findAll(ctx);
  }

  /** Récupère une fiche client du contexte actif, ou `null` si absente/hors contexte. */
  async findCustomer(ctx: TenantContext, id: string): Promise<StoredCustomer | null> {
    return this.repository.findById(ctx, id);
  }

  /**
   * Calcule le solde de crédit dû d'un client (Req. 21.3) à partir de ses entrées de
   * crédit/remboursement (fournies par le module crédits — tâche 15.3).
   *
   * @returns Le solde dû en {@link Money} (unités mineures + ISO 4217), ou `null` si aucun crédit.
   */
  balanceDue(entries: readonly CustomerCreditEntry[]): Money | null {
    return customerBalanceDue(entries);
  }
}
