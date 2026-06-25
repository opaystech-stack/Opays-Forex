import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AuditAction } from './entities/audit-log.entity';
import {
  ALLOWED_FILTER_OPS,
  DEFAULT_QUERY_LIMIT,
  isAllowedTableName,
  MAX_QUERY_LIMIT,
  parseQueryPlan,
  ParsedQueryPlan,
  TABLE_CONFIG,
} from './query-plan';

/**
 * SqlPlanValidator — traduit un `QueryPlan` (issu du LLM) en SQL **lecture seule, paramétré et
 * cloisonné**, ou refuse fermement (fail-closed) en journalisant la tentative.
 *
 * Garanties (Property 8 / Property 9, _Requirements: 4.2, 4.3, 4.6, 18.6_) :
 *  1. Seul du SQL `SELECT` est produit — jamais d'écriture (INSERT/UPDATE/DELETE/DDL).
 *  2. Aucune valeur de la Requete_IA n'est concaténée dans la chaîne SQL : toutes les valeurs sont
 *     des paramètres liés (`$1`, `$2`, ...).
 *  3. `tenant_id` et `active_store_id` sont TOUJOURS injectés comme paramètres liés en tête de
 *     `params` et appliqués au `WHERE`, quel que soit le plan — le cloisonnement ne peut être
 *     contourné par la question.
 *  4. Toute table, colonne ou opération hors liste blanche entraîne un refus + audit.
 *
 * @Injectable : câblé par DI dans les tâches d'intégration (6.5/6.8/11.1). Les tests l'instancient
 * directement en fournissant un `SqlPlanAuditSink` factice.
 */

/** Portée de cloisonnement minimale requise par le validateur (sous-ensemble de `AiScope`). */
export interface SqlPlanScope {
  /** Identifiant tenant (== Boss_ID) issu du JWT. */
  readonly tenantId: string;
  /** Boutique_Active courante (== active_store_id). */
  readonly activeStoreId: string;
  /** Auteur de la requête, pour l'audit (optionnel). */
  readonly actorId?: string;
}

/** Requête SQL validée, en lecture seule et paramétrée. */
export interface ValidatedQuery {
  /** SQL `SELECT` paramétré (placeholders Postgres `$1`..`$n`). */
  readonly sql: string;
  /** Paramètres liés ; `params[0]` = tenantId, `params[1]` = activeStoreId, puis valeurs de filtre. */
  readonly params: ReadonlyArray<string | number | boolean>;
  /** Toujours vrai : aucune requête d'écriture n'est jamais produite. */
  readonly readOnly: true;
}

/** Entrée d'audit minimale (compatible avec l'`AuditLogService`, tâche 3.13). */
export interface SqlPlanAuditEntry {
  readonly tenantId: string;
  readonly actorId: string;
  readonly action: AuditAction;
  readonly targetId?: string | null;
}

/** Puits d'audit injectable (implémenté par l'`AuditLogService` réel ; factice en test). */
export interface SqlPlanAuditSink {
  append(entry: SqlPlanAuditEntry): unknown;
}

/** Token DI pour le puits d'audit (provider câblé lors de l'intégration). */
export const SQL_PLAN_AUDIT_SINK = Symbol('SQL_PLAN_AUDIT_SINK');

/**
 * Erreur de refus sémantique : table/colonne/opération hors liste blanche (R4.6).
 * Déclenche une journalisation au Journal_Audit. Distincte de `QueryPlanParseError` (R4.5).
 */
export class DisallowedQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DisallowedQueryError';
  }
}

@Injectable()
export class SqlPlanValidator {
  constructor(
    @Optional()
    @Inject(SQL_PLAN_AUDIT_SINK)
    private readonly audit?: SqlPlanAuditSink,
  ) {}

  /**
   * Valide un plan brut (souvent un JSON LLM, type `unknown`) et produit une `ValidatedQuery`.
   *
   * - Plan structurellement malformé → `QueryPlanParseError` (non journalisé, R4.5).
   * - Table/colonne/opération non autorisée → `DisallowedQueryError` + audit (R4.6, Property 9).
   * - Sinon → SQL `SELECT` paramétré et cloisonné (Property 8).
   */
  validate(rawPlan: unknown, scope: SqlPlanScope): ValidatedQuery {
    this.assertScope(scope);

    // 1) Désérialisation typée robuste (peut lever QueryPlanParseError — jamais de crash).
    const plan: ParsedQueryPlan = parseQueryPlan(rawPlan);

    // 2) Validation sémantique fail-closed (lève DisallowedQueryError + audit en cas d'écart).
    if (!isAllowedTableName(plan.table)) {
      this.denyAndThrow(scope, `Table non autorisée: ${plan.table}`);
    }
    const config = TABLE_CONFIG[plan.table];

    const allowed = new Set(config.columns);
    const scopeColumns = new Set([config.tenantColumn, config.storeColumn]);

    // 2a) Projection : colonnes ou agrégat, strictement dans la liste blanche.
    const selectClause = this.buildSelectClause(plan, config, allowed, scope);

    // 2b) Filtres : colonnes whitelist, opérateurs whitelist, jamais sur tenant/store
    //     (la question ne peut pas élargir ni contourner le cloisonnement).
    const params: Array<string | number | boolean> = [scope.tenantId, scope.activeStoreId];
    const whereParts: string[] = [
      `${quoteIdent(config.tenantColumn)} = $1`,
      `${quoteIdent(config.storeColumn)} = $2`,
    ];

    for (const filter of plan.filters) {
      if (scopeColumns.has(filter.column)) {
        this.denyAndThrow(
          scope,
          `Filtre interdit sur la colonne de cloisonnement: ${filter.column}`,
        );
      }
      if (!allowed.has(filter.column)) {
        this.denyAndThrow(scope, `Colonne non autorisée: ${filter.column}`);
      }
      if (!(ALLOWED_FILTER_OPS as readonly string[]).includes(filter.op)) {
        this.denyAndThrow(scope, `Opérateur non autorisé: ${filter.op}`);
      }
      params.push(filter.value);
      whereParts.push(`${quoteIdent(filter.column)} ${filter.op} $${params.length}`);
    }

    // 2c) Limite bornée (défense en profondeur).
    const limit = this.clampLimit(plan.limit);

    const sql =
      `SELECT ${selectClause} FROM ${quoteIdent(plan.table)} ` +
      `WHERE ${whereParts.join(' AND ')} LIMIT ${limit}`;

    return { sql, params, readOnly: true };
  }

  private buildSelectClause(
    plan: ParsedQueryPlan,
    config: { columns: readonly string[] },
    allowed: Set<string>,
    scope: SqlPlanScope,
  ): string {
    if (plan.aggregate === 'count') {
      return 'COUNT(*) AS count';
    }
    if (plan.aggregate === 'sum' || plan.aggregate === 'avg') {
      const col = plan.aggregateColumn;
      if (!col || !allowed.has(col)) {
        this.denyAndThrow(
          scope,
          `Colonne d'agrégat non autorisée: ${String(col)}`,
        );
      }
      const fn = plan.aggregate === 'sum' ? 'SUM' : 'AVG';
      return `${fn}(${quoteIdent(col as string)}) AS ${plan.aggregate}`;
    }

    if (plan.columns.length === 0) {
      this.denyAndThrow(scope, 'Aucune colonne de projection fournie');
    }
    for (const col of plan.columns) {
      if (!allowed.has(col)) {
        this.denyAndThrow(scope, `Colonne non autorisée: ${col}`);
      }
    }
    return plan.columns.map((c) => quoteIdent(c)).join(', ');
  }

  private clampLimit(limit: number): number {
    if (!Number.isInteger(limit) || limit <= 0) {
      return DEFAULT_QUERY_LIMIT;
    }
    return Math.min(limit, MAX_QUERY_LIMIT);
  }

  private assertScope(scope: SqlPlanScope): void {
    if (
      !scope ||
      typeof scope.tenantId !== 'string' ||
      scope.tenantId.length === 0 ||
      typeof scope.activeStoreId !== 'string' ||
      scope.activeStoreId.length === 0
    ) {
      // Absence de cloisonnement = refus immédiat (fail-closed). Pas de SQL sans scope.
      throw new DisallowedQueryError(
        'Cloisonnement manquant: tenantId et activeStoreId requis',
      );
    }
  }

  /**
   * Journalise la tentative refusée puis lève `DisallowedQueryError`. L'audit est en
   * « fire-and-forget » : un échec d'audit ne masque jamais le refus de sécurité.
   */
  private denyAndThrow(scope: SqlPlanScope, reason: string): never {
    this.logDenied(scope);
    throw new DisallowedQueryError(reason);
  }

  private logDenied(scope: SqlPlanScope): void {
    if (!this.audit) {
      return;
    }
    try {
      const result = this.audit.append({
        tenantId: scope.tenantId,
        actorId: scope.actorId ?? 'unknown',
        action: 'CROSS_TENANT_DENIED',
        targetId: null,
      });
      if (
        result &&
        typeof (result as Promise<unknown>).catch === 'function'
      ) {
        (result as Promise<unknown>).catch(() => undefined);
      }
    } catch {
      /* l'audit ne doit jamais masquer le refus de sécurité */
    }
  }
}

/**
 * Échappe un identifiant SQL (table/colonne) en quotes doubles Postgres. Les identifiants
 * proviennent exclusivement de la liste blanche — ce quoting est une défense en profondeur.
 */
function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}
