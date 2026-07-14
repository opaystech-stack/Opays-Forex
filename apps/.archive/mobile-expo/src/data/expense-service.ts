// Module dépenses (couche Data) — saisie multi-modes, persistance et interrogation RAG_Structure.
//
// Feature: mobile-expo-rewrite — Phase E (UX Terrain V2 & nouveautés), tâche 22.1.
// Requirements:
//   - 12.1 : WHEN une Depense est validée, persister en local (< 1 s) puis l'ajouter à la
//            File_Sync, sans connexion réseau ni écran d'attente.
//   - 12.2/12.3 : montant entier en unités mineures + devise ISO 4217, jamais de flottant.
//   - 12.4 : IF montant/devise invalide, rejeter sans persister, conserver les données, message FR.
//   - 12.5 : trois modes de saisie — voix (Voice_Gatekeeper), OCR de reçu, formulaire tactile.
//   - 12.6 : IF voix/OCR échoue ou produit un montant invalide, basculer sur le formulaire en
//            pré-remplissant les champs reconnus (résolu par le domaine `resolveExpenseEntry`).
//   - 12.7 : associer exactement une catégorie ; défaut « Non catégorisé » si aucune sélection.
//   - 12.8 : intégrer le montant au calcul de la Marge_Nette (Ventes − Dépenses, par devise).
//   - 12.9 : rendre chaque Depense interrogeable via le RAG_Structure, par catégorie et par devise.
//
// Le service délègue :
//   - la VALIDATION du montant/devise et la résolution de catégorie aux fonctions de domaine pures
//     `validateExpenseInput` / `resolveExpenseCategoryId` (Req. 12.2, 12.3, 12.4, 12.7) ;
//   - la RÉSOLUTION du mode de saisie (voix/OCR → formulaire pré-rempli) à `resolveExpenseEntry`
//     (Req. 12.5, 12.6) ;
//   - la PERSISTANCE isolée par tenant/magasin au dépôt générique `BaseRepository`, qui enfile
//     l'entrée File_Sync (`kind: 'expense'`) dans la MÊME transaction (local-write-first,
//     Req. 12.1) lorsqu'un `SyncEnqueuer` est câblé ;
//   - l'AGRÉGATION par devise pour la Marge_Nette à `sumExpensesByCurrency` (Req. 12.8).
//
// Aucune écriture n'est effectuée tant que la validation n'est pas satisfaite : un rejet laisse
// l'état inchangé et les données saisies sont conservées par l'appelant (Req. 12.4).

import {
  DEFAULT_EXPENSE_CATEGORY_ID,
  DEFAULT_EXPENSE_CATEGORY_LABEL,
  resolveExpenseEntry,
  sumExpensesByCurrency,
  validateExpenseInput,
  type Expense,
  type ExpenseCategory,
  type ExpenseDraft,
  type ExpenseEntryResolution,
  type ExpenseField,
  type ExpenseRecognitionResult,
  type ValidatedExpenseInput,
} from '../domain/expense';
import type { Money } from '../domain/money';
import type { SqlBindValue, SqlRow } from './local-database';
import type {
  IdFactory,
  Repository,
  RepositoryDefinition,
  TenantContext,
} from './repository';

/**
 * Dépense telle que persistée : forme métier (`Expense`) + double contexte d'isolation
 * (`tenant_id` ET `store_id`) + versionnement (`updatedAt`/`version`) exigés par le dépôt
 * générique et la réconciliation de sync.
 */
export interface StoredExpense extends Expense {
  readonly tenantId: string;
  readonly storeId: string;
  readonly updatedAt: number;
  readonly version: number;
}

/**
 * Catégorie de dépense telle que persistée : forme métier (`ExpenseCategory`) + double contexte
 * d'isolation. Les catégories ne sont pas synchronisées individuellement (pas de `SyncEntityKind`
 * dédié) ; la catégorie d'une dépense voyage avec la dépense (`category_id`).
 */
export interface StoredExpenseCategory extends ExpenseCategory {
  readonly tenantId: string;
  readonly storeId: string;
}

/** Nom de la table des dépenses (cohérent avec `schema.ts` / migration `0012_expense`). */
export const EXPENSE_TABLE = 'expense';

/** Nom de la table des catégories (cohérent avec `schema.ts` / migration `0011_expense_category`). */
export const EXPENSE_CATEGORY_TABLE = 'expense_category';

/**
 * Définition de dépôt pour `StoredExpense`. `syncKind: 'expense'` déclenche l'enfilage de l'entrée
 * File_Sync dans la transaction d'écriture (atomicité opération + File_Sync — Req. 12.1). Toutes
 * les valeurs sont liées en paramètres (jamais de concaténation — Req. 3.7).
 */
export const EXPENSE_DEF: RepositoryDefinition<StoredExpense> = {
  tableName: EXPENSE_TABLE,
  syncKind: 'expense',
  idOf: (e) => e.id,
  toRow: (e): Readonly<Record<string, SqlBindValue>> => ({
    id: e.id,
    tenant_id: e.tenantId,
    store_id: e.storeId,
    amount_minor: e.amountMinor,
    currency: e.currency,
    category_id: e.categoryId,
    source: e.source,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
    version: e.version,
  }),
  fromRow: (row: SqlRow): StoredExpense => ({
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    amountMinor: Number(row['amount_minor']),
    currency: String(row['currency']),
    categoryId: String(row['category_id']),
    source: String(row['source']) as Expense['source'],
    createdAt: Number(row['created_at']),
    updatedAt: Number(row['updated_at']),
    version: Number(row['version']),
  }),
};

/**
 * Définition de dépôt pour `StoredExpenseCategory`. Pas de `syncKind` : la catégorie est une
 * donnée de référence locale, propagée implicitement via la dépense qui la cite.
 */
export const EXPENSE_CATEGORY_DEF: RepositoryDefinition<StoredExpenseCategory> = {
  tableName: EXPENSE_CATEGORY_TABLE,
  idOf: (c) => c.id,
  toRow: (c): Readonly<Record<string, SqlBindValue>> => ({
    id: c.id,
    tenant_id: c.tenantId,
    store_id: c.storeId,
    label: c.label,
  }),
  fromRow: (row: SqlRow): StoredExpenseCategory => ({
    id: String(row['id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    label: String(row['label']),
  }),
};

/** Résultat d'une saisie de dépense. */
export type ExpenseMutationResult =
  | { readonly ok: true; readonly expense: StoredExpense }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly field: ExpenseField;
      readonly message: string;
    };

/**
 * Résultat d'une saisie de dépense issue d'un mode reconnu (voix/OCR) :
 *  - `ok: true` : reconnaissance exploitable et valide, dépense persistée (Req. 12.5).
 *  - `ok: false, reason: 'fallback_form'` : échec de reconnaissance ou montant invalide ; l'UI doit
 *    afficher le formulaire tactile pré-rempli avec `prefill` et le `message` FR (Req. 12.6).
 */
export type ExpenseEntryOutcome =
  | { readonly ok: true; readonly expense: StoredExpense }
  | {
      readonly ok: false;
      readonly reason: 'fallback_form';
      readonly prefill: Extract<ExpenseEntryResolution, { mode: 'fallback_form' }>['prefill'];
      readonly message: string;
    };

/** Filtre d'interrogation RAG_Structure des dépenses (par catégorie et/ou par devise, Req. 12.9). */
export interface ExpenseQuery {
  readonly categoryId?: string;
  readonly currency?: string;
}

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Options de construction du service de gestion des dépenses. */
export interface ExpenseServiceOptions {
  /** Dépôt isolé multi-tenant des dépenses (enfile File_Sync `expense` si câblé). */
  readonly repository: Repository<StoredExpense>;
  /** Dépôt isolé multi-tenant des catégories de dépense (référence locale). */
  readonly categoryRepository: Repository<StoredExpenseCategory>;
  /** Fabrique d'identifiants (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes). */
  readonly now?: () => number;
}

/**
 * Service de gestion des dépenses (Req. 12.1–12.9).
 *
 * Offline-first : chaque saisie valide le montant/devise (champ fautif nommé en FR), résout la
 * catégorie (défaut « Non catégorisé »), puis persiste via le dépôt générique (écriture locale +
 * entrée File_Sync dans une seule transaction). La saisie vocale/OCR est résolue par le domaine :
 * en cas d'échec, l'appelant reçoit un pré-remplissage du formulaire tactile (Req. 12.6).
 */
export class ExpenseService {
  private readonly repository: Repository<StoredExpense>;
  private readonly categoryRepository: Repository<StoredExpenseCategory>;
  private readonly idFactory: IdFactory;
  private readonly now: () => number;

  constructor(options: ExpenseServiceOptions) {
    this.repository = options.repository;
    this.categoryRepository = options.categoryRepository;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Enregistre une dépense saisie au **formulaire tactile** (Req. 12.1–12.4, 12.7).
   *
   * Valide le montant/devise, résout la catégorie (défaut « Non catégorisé » — Req. 12.7), garantit
   * l'existence de la catégorie référencée, puis persiste l'entité + son entrée File_Sync dans une
   * seule transaction (Req. 12.1). En cas de rejet, **aucune écriture** : les données saisies sont
   * conservées par l'appelant (Req. 12.4).
   */
  async recordExpense(ctx: TenantContext, draft: ExpenseDraft): Promise<ExpenseMutationResult> {
    const validation = validateExpenseInput({ ...draft, source: draft.source ?? 'form' });
    if (!validation.valid) {
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }
    const expense = await this.persistValidated(ctx, validation.value, draft.id);
    return { ok: true, expense };
  }

  /**
   * Enregistre une dépense issue d'un mode reconnu — **voix** (Voice_Gatekeeper) ou **OCR de reçu**
   * (Req. 12.5, 12.6).
   *
   * Délègue la décision au domaine (`resolveExpenseEntry`) :
   *  - reconnaissance exploitable et valide → persiste la dépense (`ok: true`) ;
   *  - échec/montant invalide → renvoie `fallback_form` avec les champs reconnus à pré-remplir et un
   *    message FR ; aucune écriture n'est effectuée (Req. 12.6).
   */
  async recordFromRecognition(
    ctx: TenantContext,
    recognition: ExpenseRecognitionResult,
  ): Promise<ExpenseEntryOutcome> {
    const resolution = resolveExpenseEntry(recognition);
    if (resolution.mode === 'fallback_form') {
      return { ok: false, reason: 'fallback_form', prefill: resolution.prefill, message: resolution.message };
    }
    const expense = await this.persistValidated(ctx, resolution.value);
    return { ok: true, expense };
  }

  /** Liste les dépenses du contexte actif (isolation tenant + magasin, Req. 7.1). */
  async listExpenses(ctx: TenantContext): Promise<StoredExpense[]> {
    return this.repository.findAll(ctx);
  }

  /**
   * Interroge les dépenses via le RAG_Structure, filtrées par catégorie et/ou par devise (Req. 12.9).
   * Le filtrage s'opère sur l'ensemble déjà isolé par tenant/magasin (offline, local).
   */
  async queryExpenses(ctx: TenantContext, query: ExpenseQuery = {}): Promise<StoredExpense[]> {
    const all = await this.repository.findAll(ctx);
    return all.filter(
      (e) =>
        (query.categoryId === undefined || e.categoryId === query.categoryId) &&
        (query.currency === undefined || e.currency === query.currency),
    );
  }

  /** Liste les catégories de dépense du contexte actif. */
  async listCategories(ctx: TenantContext): Promise<StoredExpenseCategory[]> {
    return this.categoryRepository.findAll(ctx);
  }

  /**
   * Agrège, **par devise**, les montants des dépenses fournies en vue du calcul de la Marge_Nette
   * = Ventes − Dépenses (Req. 12.8). N'additionne jamais des montants de devises différentes.
   */
  totalsByCurrency(expenses: readonly StoredExpense[]): Map<string, Money> {
    return sumExpensesByCurrency(expenses);
  }

  /**
   * Garantit l'existence de la catégorie par défaut « Non catégorisé » dans le contexte actif.
   * Idempotent (INSERT OR REPLACE sur la même clé via le dépôt générique).
   */
  async ensureDefaultCategory(ctx: TenantContext): Promise<StoredExpenseCategory> {
    return this.ensureCategory(ctx, DEFAULT_EXPENSE_CATEGORY_ID, DEFAULT_EXPENSE_CATEGORY_LABEL);
  }

  /** Persiste une saisie validée : garantit la catégorie, construit l'entité, écrit (+ File_Sync). */
  private async persistValidated(
    ctx: TenantContext,
    value: ValidatedExpenseInput,
    explicitId?: string | null,
  ): Promise<StoredExpense> {
    // Exactement une catégorie : garantir que la catégorie référencée existe (Req. 12.7).
    if (value.categoryId === DEFAULT_EXPENSE_CATEGORY_ID) {
      await this.ensureDefaultCategory(ctx);
    }

    const at = this.now();
    const expense: StoredExpense = {
      id: typeof explicitId === 'string' && explicitId.length > 0 ? explicitId : this.idFactory(),
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      amountMinor: value.amountMinor,
      currency: value.currency,
      categoryId: value.categoryId,
      source: value.source,
      createdAt: at,
      updatedAt: at,
      version: 1,
    };

    await this.repository.save(ctx, expense);
    return expense;
  }

  /** Crée (ou remplace) une catégorie dans le contexte actif. */
  private async ensureCategory(
    ctx: TenantContext,
    id: string,
    label: string,
  ): Promise<StoredExpenseCategory> {
    const existing = await this.categoryRepository.findById(ctx, id);
    if (existing !== null) {
      return existing;
    }
    const category: StoredExpenseCategory = {
      id,
      label,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    };
    await this.categoryRepository.save(ctx, category);
    return category;
  }
}
