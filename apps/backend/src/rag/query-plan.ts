/**
 * QueryPlan — représentation structurée intermédiaire d'une Requete_IA de type données.
 *
 * Le Service_LLM ne produit JAMAIS de SQL brut concaténable : il produit un plan structuré
 * (table + colonnes + filtres) que le Backend traduit lui-même en SQL paramétré en lecture seule.
 * Toute valeur issue de la question devient un PARAMÈTRE LIÉ — jamais une portion de chaîne SQL.
 *
 * Ce module fournit :
 *  - les types du plan (`QueryPlan`, `QueryFilter`, ...) ;
 *  - la liste blanche des tables et colonnes interrogeables (fail-closed) ;
 *  - une désérialisation typée robuste (`parseQueryPlan`) qui rejette proprement tout plan
 *    malformé produit par le LLM, sans jamais planter.
 *
 * Tâche 3.5 — _Requirements: 4.2, 4.3, 4.6, 18.6_.
 */

/** Opérateur d'agrégation autorisé dans un plan. */
export type AggregateOp = 'count' | 'sum' | 'avg';

/** Opérateurs de comparaison autorisés dans un filtre (aucun opérateur textuel/`LIKE` libre). */
export const ALLOWED_FILTER_OPS = ['=', '!=', '<', '<=', '>', '>='] as const;
export type FilterOp = (typeof ALLOWED_FILTER_OPS)[number];

/** Valeur de filtre admissible : primitive uniquement (devient un paramètre lié). */
export type FilterValue = string | number | boolean;

/** Un filtre `colonne op valeur` ; la valeur est TOUJOURS transmise comme paramètre lié. */
export interface QueryFilter {
  readonly column: string;
  readonly op: FilterOp;
  readonly value: FilterValue;
}

/** Tables interrogeables par le RAG_Structurel (liste blanche stricte, scopables par store). */
export const ALLOWED_TABLES = ['sales', 'stock_movements', 'expenses'] as const;
export type AllowedTable = (typeof ALLOWED_TABLES)[number];

/**
 * Plan de requête structuré et VALIDÉ (table appartenant à la liste blanche).
 * Toutes les valeurs (`filters[].value`) sont des données, jamais du SQL. `limit` borne le volume
 * de résultats ; il est plafonné par le validateur.
 */
export interface QueryPlan {
  readonly table: AllowedTable;
  readonly columns: readonly string[];
  readonly filters: readonly QueryFilter[];
  readonly aggregate?: AggregateOp;
  /** Colonne agrégée pour `sum`/`avg` (ignorée pour `count`). */
  readonly aggregateColumn?: string;
  readonly limit: number;
}

/**
 * Plan de requête désérialisé mais NON encore validé sémantiquement : la structure et les types
 * sont garantis, mais `table` n'est pas encore confrontée à la liste blanche (cette vérification —
 * et l'audit associé — relèvent du `SqlPlanValidator`, R4.6).
 */
export interface ParsedQueryPlan {
  /** Nom de table non vide, pas nécessairement autorisé (validé en aval, avec audit). */
  readonly table: string;
  readonly columns: readonly string[];
  readonly filters: readonly QueryFilter[];
  readonly aggregate?: AggregateOp;
  readonly aggregateColumn?: string;
  readonly limit: number;
}

/**
 * Configuration par table : colonne tenant + colonne store (cloisonnement double niveau, toujours
 * injectées comme paramètres liés) et liste blanche des colonnes sélectionnables / filtrables.
 */
export interface TableConfig {
  /** Colonne portant le `tenant_id` (== Boss_ID). Toujours filtrée par paramètre lié. */
  readonly tenantColumn: string;
  /** Colonne portant le `store_id` (== active_store_id). Toujours filtrée par paramètre lié. */
  readonly storeColumn: string;
  /** Colonnes autorisées en projection et en filtre (liste blanche). */
  readonly columns: readonly string[];
}

/**
 * Liste blanche colonnes par table. Les noms reflètent les entités TypeORM existantes
 * (`SaleEntity`, `StockMovementEntity`, `ExpenseEntity`). Aucune colonne hors de cet ensemble
 * n'est interrogeable.
 *
 * NB : les colonnes sont nommées comme les propriétés TypeORM (camelCase) — ce sont les noms réels
 * des colonnes Postgres générées par la stratégie de nommage par défaut, donc les seuls valides
 * dans le SQL produit. Le tableau « expenses » de la conception liste les mêmes colonnes en
 * snake_case logique : `amount_minor`→`amountMinor`, `created_at`→`createdAt`,
 * `store_id`→`storeId`, `tenant_id`→`tenantId` (R5.3–R5.6).
 */
export const TABLE_CONFIG: Readonly<Record<AllowedTable, TableConfig>> = {
  sales: {
    tenantColumn: 'tenantId',
    storeColumn: 'storeId',
    columns: [
      'id',
      'tenantId',
      'storeId',
      'customerId',
      'currency',
      'subtotalMinor',
      'discountMinor',
      'totalMinor',
      'createdAt',
    ],
  },
  stock_movements: {
    tenantColumn: 'tenantId',
    storeColumn: 'storeId',
    columns: [
      'id',
      'tenantId',
      'storeId',
      'productId',
      'type',
      'quantity',
      'unitCostMinor',
      'reason',
      'saleId',
      'createdAt',
    ],
  },
  // Table `expenses` (Module_Depenses) — RAG_Structurel des dépenses (R5.3–R5.6).
  // Colonnes restreintes au strict nécessaire pour la marge nette (Σ amountMinor) et l'historique
  // par Categorie_Depense / période. Tout est en lecture seule, paramétré et cloisonné par le
  // SqlPlanValidator (tenantId/storeId injectés en paramètres liés).
  expenses: {
    tenantColumn: 'tenantId',
    storeColumn: 'storeId',
    columns: ['tenantId', 'storeId', 'amountMinor', 'currency', 'category', 'createdAt'],
  },
};

/** Borne maximale de `limit` (défense en profondeur contre l'exfiltration massive). */
export const MAX_QUERY_LIMIT = 1000;
/** `limit` par défaut quand le plan n'en fournit pas. */
export const DEFAULT_QUERY_LIMIT = 100;

/**
 * Erreur de désérialisation : le plan produit par le LLM est structurellement malformé.
 * Correspond à « question non interprétable » (R4.5) — N'EST PAS journalisée comme tentative.
 */
export class QueryPlanParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QueryPlanParseError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isFilterValue(value: unknown): value is FilterValue {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    isFiniteNumber(value)
  );
}

/** Indique si un nom de table appartient à la liste blanche (utilisé par le validateur). */
export function isAllowedTableName(value: string): value is AllowedTable {
  return (ALLOWED_TABLES as readonly string[]).includes(value);
}

function isFilterOp(value: unknown): value is FilterOp {
  return (
    typeof value === 'string' &&
    (ALLOWED_FILTER_OPS as readonly string[]).includes(value)
  );
}

function isAggregateOp(value: unknown): value is AggregateOp {
  return value === 'count' || value === 'sum' || value === 'avg';
}

function parseFilter(raw: unknown, index: number): QueryFilter {
  if (!isPlainObject(raw)) {
    throw new QueryPlanParseError(`filters[${index}] doit être un objet`);
  }
  if (typeof raw.column !== 'string' || raw.column.length === 0) {
    throw new QueryPlanParseError(`filters[${index}].column invalide`);
  }
  if (!isFilterOp(raw.op)) {
    throw new QueryPlanParseError(`filters[${index}].op non autorisé`);
  }
  if (!isFilterValue(raw.value)) {
    throw new QueryPlanParseError(
      `filters[${index}].value doit être une primitive (string/number/boolean)`,
    );
  }
  return { column: raw.column, op: raw.op, value: raw.value };
}

/**
 * Désérialise et type un plan brut (souvent issu d'un JSON LLM) en `ParsedQueryPlan`
 * structurellement sûr. NE FAIT AUCUN cast non vérifié : chaque champ est contrôlé. En cas de
 * structure invalide, lève `QueryPlanParseError` — jamais d'exception non typée ni de crash.
 *
 * NB : la validation *sémantique* (table/colonnes en liste blanche, cloisonnement, audit) relève du
 * `SqlPlanValidator` ; ici on garantit uniquement une forme typée sûre. Une table bien formée mais
 * non autorisée passe donc la désérialisation et sera refusée + journalisée par le validateur (R4.6).
 */
export function parseQueryPlan(raw: unknown): ParsedQueryPlan {
  if (!isPlainObject(raw)) {
    throw new QueryPlanParseError('Le plan de requête doit être un objet');
  }

  if (typeof raw.table !== 'string' || raw.table.length === 0) {
    throw new QueryPlanParseError('table absente ou invalide');
  }

  if (!Array.isArray(raw.columns)) {
    throw new QueryPlanParseError('columns doit être un tableau');
  }
  const columns: string[] = [];
  for (let i = 0; i < raw.columns.length; i += 1) {
    const col = raw.columns[i];
    if (typeof col !== 'string' || col.length === 0) {
      throw new QueryPlanParseError(`columns[${i}] doit être une chaîne non vide`);
    }
    columns.push(col);
  }

  const rawFilters = raw.filters ?? [];
  if (!Array.isArray(rawFilters)) {
    throw new QueryPlanParseError('filters doit être un tableau');
  }
  const filters = rawFilters.map((f, i) => parseFilter(f, i));

  let aggregate: AggregateOp | undefined;
  if (raw.aggregate !== undefined && raw.aggregate !== null) {
    if (!isAggregateOp(raw.aggregate)) {
      throw new QueryPlanParseError('aggregate non autorisé');
    }
    aggregate = raw.aggregate;
  }

  let aggregateColumn: string | undefined;
  if (raw.aggregateColumn !== undefined && raw.aggregateColumn !== null) {
    if (typeof raw.aggregateColumn !== 'string' || raw.aggregateColumn.length === 0) {
      throw new QueryPlanParseError('aggregateColumn doit être une chaîne non vide');
    }
    aggregateColumn = raw.aggregateColumn;
  }

  let limit = DEFAULT_QUERY_LIMIT;
  if (raw.limit !== undefined && raw.limit !== null) {
    if (!isFiniteNumber(raw.limit) || !Number.isInteger(raw.limit)) {
      throw new QueryPlanParseError('limit doit être un entier');
    }
    if (raw.limit <= 0) {
      throw new QueryPlanParseError('limit doit être strictement positif');
    }
    limit = raw.limit;
  }

  return { table: raw.table, columns, filters, aggregate, aggregateColumn, limit };
}
