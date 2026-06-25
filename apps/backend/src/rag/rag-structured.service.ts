import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  LLM_PROVIDER,
  LlmProvider,
} from '../ai/intelligence-providers';
import { AiScope, toAuditSnapshot } from './ai-scope';
import { AuditLogService } from './audit-log.service';
import {
  ALLOWED_TABLES,
  QueryPlanParseError,
  TABLE_CONFIG,
} from './query-plan';
import {
  DisallowedQueryError,
  SqlPlanScope,
  SqlPlanValidator,
  ValidatedQuery,
} from './sql-plan.validator';

/**
 * RagStructuredService — RAG_Structurel : répond à une Requete_IA de type données en traduisant la
 * question en langage naturel en une requête SQL **paramétrée, en lecture seule et cloisonnée**,
 * exécutée uniquement sur la Boutique_Active, puis résumée en français (R4, R18.6).
 *
 * Pipeline (design §B3 / §Architecture « Pipeline RAG structuré ») :
 *  1. NL → `QueryPlan` via le `LlmProvider` — le LLM ne produit JAMAIS de SQL brut concaténable,
 *     seulement un plan structuré (table + colonnes + filtres) sous forme de JSON (R4.1).
 *  2. `SqlPlanValidator.validate(plan, scope)` → `ValidatedQuery` en lecture seule, paramétrée,
 *     avec `tenantId` + `activeStoreId` TOUJOURS injectés comme paramètres liés (R4.2, R4.3, 18.6).
 *  3. Exécution paramétrée (bind params) via le `RagSqlExecutor` (jamais de concaténation).
 *  4. Résumé métier en français via le `LlmProvider` (R4.4).
 *
 * Gestion d'erreurs (fail-closed) :
 *  - Traduction LLM impossible ou plan structurellement malformé (`QueryPlanParseError`) →
 *    message FR « question non interprétable » (R4.5). NON journalisé comme tentative.
 *  - Plan ciblant une table/opération non autorisée (`DisallowedQueryError`) → message FR ; le
 *    refus et sa journalisation au Journal_Audit sont déjà assurés par le `SqlPlanValidator` (R4.6).
 *  - Exécution réussie → journalisation `RAG_SQL_EXEC` au Journal_Audit (R18.5).
 *
 * @Injectable : câblé par DI lors de l'intégration (tâches 6.8/11.1). Les tests l'instancient
 * directement avec un `LlmProvider` factice et un `RagSqlExecutor` factice.
 */

/** Réponse du RAG_Structurel à une Requete_IA de type données. */
export interface StructuredAnswer {
  /** Reponse_IA en français : résumé métier, ou message d'erreur explicatif. */
  readonly answer: string;
  /** Vrai si la question a pu être traduite, validée et exécutée ; faux sinon. */
  readonly interpreted: boolean;
}

/** Une ligne de résultat SQL (paire colonne → valeur). */
export type SqlRow = Record<string, unknown>;

/**
 * Exécuteur de requêtes SQL **paramétrées** du RAG_Structurel. Reçoit une `ValidatedQuery` déjà
 * cloisonnée et en lecture seule ; n'exécute QUE des paramètres liés (jamais de concaténation).
 *
 * L'implémentation de production (`TypeOrmRagSqlExecutor`) délègue à `DataSource.query(sql, params)`
 * (PostgreSQL). Les tests fournissent un exécuteur factice.
 */
export interface RagSqlExecutor {
  run(query: ValidatedQuery): Promise<SqlRow[]>;
}

/** Token DI pour l'exécuteur SQL (provider câblé lors de l'intégration 6.8/11.1). */
export const RAG_SQL_EXECUTOR = Symbol('RAG_SQL_EXECUTOR');

/** Message FR retourné quand la question ne peut pas être interprétée (R4.5). */
export const FR_UNINTERPRETABLE =
  "Désolé, je n'ai pas pu interpréter votre question. " +
  'Reformulez-la en précisant les ventes ou les mouvements de stock concernés.';

/** Message FR retourné quand le plan vise une donnée/opération non autorisée (R4.6). */
export const FR_UNAUTHORIZED =
  "Désolé, cette question porte sur des données qui ne peuvent pas être consultées ici.";

/** Message FR retourné quand la requête s'exécute mais ne renvoie aucune donnée. */
export const FR_NO_DATA =
  'Aucune donnée ne correspond à votre question pour la boutique active.';

/**
 * System prompt verrouillé décrivant au LLM le format de plan attendu. Le LLM répond
 * EXCLUSIVEMENT par un objet JSON `QueryPlan` ; toute valeur de filtre est une donnée (jamais du
 * SQL). Les tables et opérations hors liste blanche seront de toute façon refusées par le
 * validateur (défense en profondeur).
 */
const TRANSLATION_SYSTEM_PROMPT = buildTranslationSystemPrompt();

@Injectable()
export class RagStructuredService {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly validator: SqlPlanValidator,
    @Inject(RAG_SQL_EXECUTOR) private readonly executor: RagSqlExecutor,
    @Optional() private readonly audit?: AuditLogService,
  ) {}

  /**
   * Répond à une Requete_IA de type données pour la Boutique_Active du `scope`.
   *
   * @param scope    Périmètre de cloisonnement résolu (tenant + Boutique_Active).
   * @param question Question en langage naturel du Commercant.
   * @param actorId  Auteur de la requête (pour l'audit). Issu du JWT (`AuthUser.sub`).
   */
  async ask(
    scope: AiScope,
    question: string,
    actorId?: string,
  ): Promise<StructuredAnswer> {
    const actor = actorId ?? 'unknown';
    const sqlScope: SqlPlanScope = {
      tenantId: scope.tenantId,
      activeStoreId: scope.activeStoreId,
      actorId: actor,
    };

    // 1) NL → plan structuré (JSON) via le LLM. Toute défaillance = question non interprétable.
    let rawPlan: unknown;
    try {
      rawPlan = await this.translate(question);
    } catch {
      return uninterpretable();
    }

    // 2) Validation fail-closed → SQL paramétré, lecture seule, cloisonné.
    let validated: ValidatedQuery;
    try {
      validated = this.validator.validate(rawPlan, sqlScope);
    } catch (error) {
      // Plan malformé → « non interprétable » (R4.5), sans journalisation (port du validateur).
      if (error instanceof QueryPlanParseError) {
        return uninterpretable();
      }
      // Table/opération non autorisée → refus déjà journalisé par le validateur (R4.6).
      if (error instanceof DisallowedQueryError) {
        return { answer: FR_UNAUTHORIZED, interpreted: false };
      }
      throw error;
    }

    // 3) Exécution paramétrée (bind params uniquement) sur la Boutique_Active.
    const rows = await this.executor.run(validated);

    // 4) Journal_Audit : exécution RAG_Structurel réussie (R18.5).
    await this.logExecution(scope, actor, validated);

    // 5) Résumé métier en français (R4.4).
    if (rows.length === 0) {
      return { answer: FR_NO_DATA, interpreted: true };
    }
    const summary = await this.summarize(question, rows);
    return { answer: summary, interpreted: true };
  }

  /**
   * Demande au LLM de traduire la question en un plan structuré JSON, puis l'extrait en objet.
   * Aucune valeur de la question n'est interprétée comme du SQL : on obtient un plan que le
   * `SqlPlanValidator` traduira lui-même en requête paramétrée.
   */
  private async translate(question: string): Promise<unknown> {
    const result = await this.llm.generate({
      prompt: question,
      system: TRANSLATION_SYSTEM_PROMPT,
      language: 'fr',
    });
    return extractJsonObject(result.text);
  }

  /** Produit un résumé métier en français à partir des lignes retournées par la requête. */
  private async summarize(question: string, rows: SqlRow[]): Promise<string> {
    const result = await this.llm.generate({
      prompt: question,
      system:
        'Tu es un assistant commercial. Résume en français, de façon concise et factuelle, ' +
        'le résultat de données ci-dessous pour répondre à la question du commerçant. ' +
        'Ne mentionne jamais de SQL ni de détails techniques.',
      context: rows.map((row) => safeJson(row)),
      language: 'fr',
    });
    return result.text;
  }

  /** Journalise l'exécution RAG_Structurel (best-effort : n'interrompt jamais la réponse). */
  private async logExecution(
    scope: AiScope,
    actorId: string,
    validated: ValidatedQuery,
  ): Promise<void> {
    if (!this.audit) {
      return;
    }
    try {
      await this.audit.append({
        tenantId: scope.tenantId,
        actorId,
        action: 'RAG_SQL_EXEC',
        scope: toAuditSnapshot(scope),
        targetId: tableFromSql(validated.sql),
      });
    } catch {
      /* l'audit ne doit jamais masquer une réponse métier valide */
    }
  }
}

/** Réponse FR « non interprétable » réutilisable. */
function uninterpretable(): StructuredAnswer {
  return { answer: FR_UNINTERPRETABLE, interpreted: false };
}

/**
 * Extrait un objet JSON depuis le texte du LLM. Tolère les fences markdown et le texte autour de
 * l'objet. Lève `QueryPlanParseError` si aucun objet JSON exploitable n'est trouvé — ce qui mène
 * au message FR « non interprétable » (R4.5).
 */
export function extractJsonObject(text: unknown): unknown {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new QueryPlanParseError('Réponse de traduction vide');
  }
  const cleaned = text.trim();

  // Tentative directe.
  const direct = tryParseJson(cleaned);
  if (direct !== undefined) {
    return direct;
  }

  // Repli : extraire le premier bloc `{ ... }` équilibré.
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const candidate = cleaned.slice(start, end + 1);
    const parsed = tryParseJson(candidate);
    if (parsed !== undefined) {
      return parsed;
    }
  }

  throw new QueryPlanParseError('Aucun plan JSON exploitable dans la réponse du LLM');
}

function tryParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Sérialise une ligne sans jamais lever (lignes potentiellement non sérialisables). */
function safeJson(row: SqlRow): string {
  try {
    return JSON.stringify(row) ?? '';
  } catch {
    return '';
  }
}

/**
 * Extrait le nom de table (entre guillemets doubles après `FROM`) du SQL validé, pour la cible
 * d'audit. Best-effort : renvoie `null` si introuvable.
 */
function tableFromSql(sql: string): string | null {
  const match = sql.match(/FROM\s+"([^"]+)"/i);
  return match ? match[1] : null;
}

/**
 * Construit le system prompt de traduction à partir de la liste blanche réelle (tables + colonnes),
 * garantissant que les capacités annoncées au LLM reflètent exactement ce que le validateur accepte.
 */
function buildTranslationSystemPrompt(): string {
  const tables = ALLOWED_TABLES.map((table) => {
    const cfg = TABLE_CONFIG[table];
    return `- "${table}" (colonnes: ${cfg.columns.join(', ')})`;
  }).join('\n');

  return (
    'Tu traduis une question métier en un PLAN DE REQUÊTE structuré, au format JSON STRICT. ' +
    "Tu ne produis JAMAIS de SQL. Réponds UNIQUEMENT par un objet JSON, sans texte autour.\n" +
    'Schéma du plan : { "table": string, "columns": string[], ' +
    '"filters": [{ "column": string, "op": "=" | "!=" | "<" | "<=" | ">" | ">=", "value": string|number|boolean }], ' +
    '"aggregate"?: "count" | "sum" | "avg", "aggregateColumn"?: string, "limit"?: number }.\n' +
    'Tables et colonnes disponibles :\n' +
    tables +
    "\nN'inclus jamais de filtre sur tenantId ou storeId : le cloisonnement est appliqué automatiquement."
  );
}
