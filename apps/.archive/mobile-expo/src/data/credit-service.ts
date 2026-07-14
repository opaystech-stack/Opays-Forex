// Crédits et remboursements clients (couche Data) — saisie, persistance et calcul du solde dû.
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 15.3.
// Requirements:
//   - 21.4 : WHEN crédit/remboursement de montant entier 1..999 999 999 999 unités mineures et
//            devise ISO 4217, persister l'opération dans Expo_SQLite et l'ajouter à la File_Sync
//            en moins de 1 s.
//   - 21.5 : IF montant hors bornes, devise non conforme ISO 4217, OU remboursement > solde dû,
//            rejeter l'opération sans modifier ni le solde ni la File_Sync, afficher un message FR
//            indiquant la cause du rejet.
//   - 21.6 (conflit de crédits concurrents : conserver les deux + alerte) est assuré par le moteur
//            de synchronisation (tâche 7.2, `resolveConflict('credit', …)`) ; ce service se contente
//            d'enfiler l'entrée File_Sync (`kind: 'credit'`).
//
// Le service délègue :
//   - la VALIDATION du montant/devise et la règle « remboursement ≤ solde dû » à la fonction de
//     domaine pure `validateCreditInput` (Req. 21.5) ;
//   - le CALCUL du solde dû (par devise) à la fonction de domaine pure `customerBalanceDue`
//     (Req. 21.3, réutilisée pour borner les remboursements) ;
//   - la PERSISTANCE isolée par tenant/magasin au dépôt générique `BaseRepository`, qui enfile
//     l'entrée File_Sync (`kind: 'credit'`) dans la MÊME transaction (local-write-first, Req. 21.4)
//     lorsqu'un `SyncEnqueuer` est câblé.
//
// Aucune écriture n'est effectuée tant que la validation n'est pas satisfaite : un rejet laisse le
// solde et la File_Sync inchangés, et les données saisies sont conservées par l'appelant (Req. 21.5).

import { customerBalanceDue } from '../domain/customer';
import {
  validateCreditInput,
  type Credit,
  type CreditDraft,
  type CreditField,
} from '../domain/credit';
import type { Money } from '../domain/money';
import type { SqlBindValue, SqlRow } from './local-database';
import type {
  IdFactory,
  Repository,
  RepositoryDefinition,
  TenantContext,
} from './repository';

/**
 * Opération de crédit/remboursement telle que persistée : forme métier (`Credit`) + double
 * contexte d'isolation (`tenant_id` ET `store_id`) + versionnement (`updatedAt`/`version`) exigés
 * par le dépôt générique et la réconciliation de sync (conflit de crédits — Req. 21.6).
 */
export interface StoredCredit extends Credit {
  readonly tenantId: string;
  readonly storeId: string;
  readonly updatedAt: number;
  readonly version: number;
}

/** Nom de la table des crédits (cohérent avec `schema.ts` / migration `0013_credit`). */
export const CREDIT_TABLE = 'credit';

/**
 * Définition de dépôt pour `StoredCredit`. `syncKind: 'credit'` déclenche l'enfilage de l'entrée
 * File_Sync dans la transaction d'écriture (atomicité opération + File_Sync — Req. 21.4). Toutes
 * les valeurs sont liées en paramètres (jamais de concaténation — Req. 3.7).
 */
export const CREDIT_DEF: RepositoryDefinition<StoredCredit> = {
  tableName: CREDIT_TABLE,
  syncKind: 'credit',
  idOf: (c) => c.id,
  toRow: (c): Readonly<Record<string, SqlBindValue>> => ({
    id: c.id,
    tenant_id: c.tenantId,
    store_id: c.storeId,
    customer_id: c.customerId,
    kind: c.kind,
    amount_minor: c.amountMinor,
    currency: c.currency,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    version: c.version,
  }),
  fromRow: (row: SqlRow): StoredCredit => ({
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    customerId: String(row['customer_id']),
    kind: String(row['kind']) as Credit['kind'],
    amountMinor: Number(row['amount_minor']),
    currency: String(row['currency']),
    createdAt: Number(row['created_at']),
    updatedAt: Number(row['updated_at']),
    version: Number(row['version']),
  }),
};

/** Résultat d'une saisie de crédit/remboursement. */
export type CreditMutationResult =
  | { readonly ok: true; readonly credit: StoredCredit }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly field: CreditField;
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

/** Options de construction du service de gestion des crédits. */
export interface CreditServiceOptions {
  /** Dépôt isolé multi-tenant des opérations de crédit (enfile File_Sync `credit` si câblé). */
  readonly repository: Repository<StoredCredit>;
  /** Fabrique d'identifiants (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes). */
  readonly now?: () => number;
}

/**
 * Service de gestion des crédits et remboursements clients (Req. 21.4, 21.5).
 *
 * Offline-first : chaque opération calcule le solde dû courant du client (dans la devise de
 * l'opération), valide la saisie (champ fautif nommé en FR — y compris « remboursement > solde
 * dû »), puis persiste via le dépôt générique (écriture locale + entrée File_Sync dans une seule
 * transaction). En cas de rejet, ni le solde ni la File_Sync ne sont modifiés (Req. 21.5).
 */
export class CreditService {
  private readonly repository: Repository<StoredCredit>;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: CreditServiceOptions) {
    this.repository = options.repository;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Enregistre un crédit ou un remboursement (Req. 21.4, 21.5).
   *
   * Calcule d'abord le solde dû courant du client dans la devise de l'opération (lecture seule),
   * valide la saisie (montant/devise + « remboursement ≤ solde dû »), puis persiste l'entité et son
   * entrée File_Sync dans une seule transaction (Req. 21.4). En cas de rejet, **aucune écriture** :
   * le solde et la File_Sync restent inchangés, les données saisies sont conservées (Req. 21.5).
   */
  async recordCredit(ctx: TenantContext, draft: CreditDraft): Promise<CreditMutationResult> {
    // Solde dû courant du client dans la devise de l'opération (lecture seule, ne modifie rien).
    const currentBalanceDueMinor = await this.balanceDueMinor(
      ctx,
      typeof draft.customerId === 'string' ? draft.customerId : '',
      typeof draft.currency === 'string' ? draft.currency : '',
    );

    const validation = validateCreditInput(draft, currentBalanceDueMinor);
    if (!validation.valid) {
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }

    const at = this.now();
    const credit: StoredCredit = {
      id: typeof draft.id === 'string' && draft.id.length > 0 ? draft.id : this.idFactory(),
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      customerId: validation.value.customerId,
      kind: validation.value.kind,
      amountMinor: validation.value.amountMinor,
      currency: validation.value.currency,
      createdAt: at,
      updatedAt: at,
      version: 1,
    };

    await this.repository.save(ctx, credit);
    return { ok: true, credit };
  }

  /** Liste toutes les opérations de crédit du contexte actif (isolation tenant + magasin, Req. 7.1). */
  async listCredits(ctx: TenantContext): Promise<StoredCredit[]> {
    return this.repository.findAll(ctx);
  }

  /** Opérations de crédit/remboursement d'un client donné (isolées par tenant/magasin). */
  async creditsForCustomer(ctx: TenantContext, customerId: string): Promise<StoredCredit[]> {
    const all = await this.repository.findAll(ctx);
    return all.filter((c) => c.customerId === customerId);
  }

  /**
   * Calcule le solde de crédit dû d'un client **dans une devise donnée** (Req. 21.3, 21.5), à
   * partir de ses opérations persistées : somme des crédits − somme des remboursements.
   *
   * @returns Le solde dû en {@link Money} (unités mineures + ISO 4217), ou `null` si le client n'a
   *   aucune opération dans cette devise.
   */
  async balanceDueForCustomer(
    ctx: TenantContext,
    customerId: string,
    currency: string,
  ): Promise<Money | null> {
    const entries = (await this.creditsForCustomer(ctx, customerId)).filter(
      (c) => c.currency === currency,
    );
    return customerBalanceDue(entries);
  }

  /** Solde dû courant en unités mineures (0 si aucune opération dans la devise). */
  private async balanceDueMinor(
    ctx: TenantContext,
    customerId: string,
    currency: string,
  ): Promise<number> {
    if (customerId.length === 0 || currency.length === 0) {
      return 0;
    }
    const balance = await this.balanceDueForCustomer(ctx, customerId, currency);
    return balance?.amountMinor ?? 0;
  }
}
