import { Role } from '../common/auth/roles.enum';
import {
  LlmEmbedResult,
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
} from '../ai/intelligence-providers';
import { AiScope } from './ai-scope';
import {
  FR_NO_DATA,
  FR_UNAUTHORIZED,
  FR_UNINTERPRETABLE,
  RagSqlExecutor,
  RagStructuredService,
  SqlRow,
  extractJsonObject,
} from './rag-structured.service';
import {
  SqlPlanAuditEntry,
  SqlPlanAuditSink,
  SqlPlanValidator,
  ValidatedQuery,
} from './sql-plan.validator';

/**
 * Tests unitaires (exemples + cas limites) du `RagStructuredService` (tâche 6.5).
 *
 * Les dépendances sont injectées directement par des doubles in-process (aucun mock de framework) :
 *  - `QueueLlmProvider` : rend des réponses prédéfinies dans l'ordre des appels `generate`.
 *  - `RecordingExecutor` : capture la `ValidatedQuery` exécutée et rend des lignes prédéfinies.
 *  - `RecordingAuditSink` : capture les entrées d'audit (réutilisé par le validateur et le service).
 *
 * Les propriétés P8/P9 (SQL lecture seule paramétré ; refus + audit des plans non autorisés) sont
 * déjà couvertes par `sql-plan.validator.spec.ts` ; aucun PBT n'est dupliqué ici.
 */

const SCOPE: AiScope = Object.freeze({
  tenantId: 'tenant-boss-1',
  role: Role.PROPRIETAIRE,
  activeStoreId: 'store-active-1',
  allowedStoreIds: Object.freeze(['store-active-1', 'store-2']),
  consolidated: false,
});

/** LlmProvider factice rendant des textes `generate` prédéfinis, dans l'ordre. */
class QueueLlmProvider implements LlmProvider {
  readonly prompts: LlmGenerateInput[] = [];
  private readonly responses: string[];

  constructor(responses: string[]) {
    this.responses = [...responses];
  }

  async embed(): Promise<LlmEmbedResult> {
    return { vectors: [], model: 'test' };
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    this.prompts.push(input);
    const text = this.responses.shift();
    if (text === undefined) {
      throw new Error('Aucune réponse LLM prédéfinie restante');
    }
    return { text, model: 'test' };
  }
}

/** LlmProvider factice qui échoue toujours (simule une indisponibilité de traduction). */
class FailingLlmProvider implements LlmProvider {
  async embed(): Promise<LlmEmbedResult> {
    return { vectors: [], model: 'test' };
  }
  async generate(): Promise<LlmGenerateResult> {
    throw new Error('LLM indisponible');
  }
}

class RecordingExecutor implements RagSqlExecutor {
  readonly queries: ValidatedQuery[] = [];
  constructor(private readonly rows: SqlRow[]) {}
  async run(query: ValidatedQuery): Promise<SqlRow[]> {
    this.queries.push(query);
    return this.rows;
  }
}

class ThrowingExecutor implements RagSqlExecutor {
  async run(): Promise<SqlRow[]> {
    throw new Error("L'exécuteur ne doit pas être appelé");
  }
}

class RecordingAuditSink implements SqlPlanAuditSink {
  readonly entries: SqlPlanAuditEntry[] = [];
  append(entry: SqlPlanAuditEntry): void {
    this.entries.push(entry);
  }
}

function makeService(
  llm: LlmProvider,
  executor: RagSqlExecutor,
  audit: RecordingAuditSink,
): RagStructuredService {
  // Le validateur et le service partagent le même puits d'audit pour les vérifications.
  const validator = new SqlPlanValidator(audit);
  const auditService = {
    append: (entry: {
      tenantId: string;
      actorId: string;
      action: SqlPlanAuditEntry['action'];
      targetId?: string | null;
    }) => {
      audit.append({
        tenantId: entry.tenantId,
        actorId: entry.actorId,
        action: entry.action,
        targetId: entry.targetId ?? null,
      });
      return Promise.resolve(undefined as never);
    },
  };
  return new RagStructuredService(
    llm,
    validator,
    executor,
    auditService as never,
  );
}

describe('RagStructuredService — exemples (unit)', () => {
  it('plan valide → SQL paramétré scopé exécuté + résumé métier FR + audit RAG_SQL_EXEC', async () => {
    const plan = JSON.stringify({
      table: 'sales',
      columns: ['id', 'totalMinor'],
      filters: [{ column: 'currency', op: '=', value: 'CDF' }],
      limit: 10,
    });
    const llm = new QueueLlmProvider([plan, 'Vous avez 3 ventes en CDF.']);
    const executor = new RecordingExecutor([
      { id: 's1', totalMinor: 1500 },
      { id: 's2', totalMinor: 2500 },
    ]);
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Combien de ventes en CDF ?', 'user-1');

    expect(result.interpreted).toBe(true);
    expect(result.answer).toBe('Vous avez 3 ventes en CDF.');

    // La requête exécutée est paramétrée et scopée tenant + store.
    expect(executor.queries).toHaveLength(1);
    const query = executor.queries[0];
    expect(query.readOnly).toBe(true);
    expect(query.sql).toBe(
      'SELECT "id", "totalMinor" FROM "sales" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 AND "currency" = $3 LIMIT 10',
    );
    expect(query.params).toEqual(['tenant-boss-1', 'store-active-1', 'CDF']);

    // Audit d'exécution RAG_Structurel réussi.
    const exec = audit.entries.find((e) => e.action === 'RAG_SQL_EXEC');
    expect(exec).toBeDefined();
    expect(exec?.tenantId).toBe('tenant-boss-1');
    expect(exec?.actorId).toBe('user-1');
    expect(exec?.targetId).toBe('sales');
  });

  it('exécution sans résultat → message FR « aucune donnée » mais audit d’exécution présent', async () => {
    const plan = JSON.stringify({
      table: 'stock_movements',
      columns: [],
      filters: [],
      aggregate: 'count',
      limit: 1,
    });
    const llm = new QueueLlmProvider([plan]); // pas de second appel : pas de résumé si vide
    const executor = new RecordingExecutor([]);
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Mouvements de stock ?', 'user-1');

    expect(result.interpreted).toBe(true);
    expect(result.answer).toBe(FR_NO_DATA);
    expect(audit.entries.some((e) => e.action === 'RAG_SQL_EXEC')).toBe(true);
  });

  it('question non traduisible (texte non JSON) → message FR, aucune exécution', async () => {
    const llm = new QueueLlmProvider(['Je ne sais pas répondre à cela.']);
    const executor = new ThrowingExecutor();
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Quelle est la météo ?', 'user-1');

    expect(result.interpreted).toBe(false);
    expect(result.answer).toBe(FR_UNINTERPRETABLE);
    expect(audit.entries).toHaveLength(0);
  });

  it('plan structurellement malformé → message FR « non interprétable », non journalisé', async () => {
    const llm = new QueueLlmProvider([JSON.stringify({ table: 42 })]);
    const executor = new ThrowingExecutor();
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Question ambiguë', 'user-1');

    expect(result.interpreted).toBe(false);
    expect(result.answer).toBe(FR_UNINTERPRETABLE);
    expect(audit.entries).toHaveLength(0);
  });

  it('table non autorisée → refusé (message FR) et tentative journalisée par le validateur', async () => {
    const plan = JSON.stringify({
      table: 'users',
      columns: ['id'],
      filters: [],
      limit: 5,
    });
    const llm = new QueueLlmProvider([plan]);
    const executor = new ThrowingExecutor();
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Donne-moi les utilisateurs', 'user-1');

    expect(result.interpreted).toBe(false);
    expect(result.answer).toBe(FR_UNAUTHORIZED);
    // Refus journalisé (CROSS_TENANT_DENIED) par le SqlPlanValidator ; aucune exécution.
    expect(audit.entries.some((e) => e.action === 'CROSS_TENANT_DENIED')).toBe(true);
    expect(audit.entries.some((e) => e.action === 'RAG_SQL_EXEC')).toBe(false);
  });

  it("indisponibilité du LLM de traduction → message FR « non interprétable »", async () => {
    const llm = new FailingLlmProvider();
    const executor = new ThrowingExecutor();
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(SCOPE, 'Combien de ventes ?', 'user-1');

    expect(result.interpreted).toBe(false);
    expect(result.answer).toBe(FR_UNINTERPRETABLE);
  });

  it('plan dépenses par catégorie/période → SUM scopé exécuté + résumé FR + audit (R5.4)', async () => {
    const plan = JSON.stringify({
      table: 'expenses',
      columns: [],
      filters: [{ column: 'category', op: '=', value: 'electricite' }],
      aggregate: 'sum',
      aggregateColumn: 'amountMinor',
      limit: 1,
    });
    const llm = new QueueLlmProvider([plan, 'Vous avez dépensé 12 000 CDF en électricité.']);
    const executor = new RecordingExecutor([{ sum: 12000 }]);
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    const result = await service.ask(
      SCOPE,
      "Combien a-t-on dépensé en électricité ce mois-ci ?",
      'user-1',
    );

    expect(result.interpreted).toBe(true);
    expect(result.answer).toBe('Vous avez dépensé 12 000 CDF en électricité.');

    expect(executor.queries).toHaveLength(1);
    const query = executor.queries[0];
    expect(query.readOnly).toBe(true);
    expect(query.sql).toBe(
      'SELECT SUM("amountMinor") AS sum FROM "expenses" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 AND "category" = $3 LIMIT 1',
    );
    expect(query.params).toEqual(['tenant-boss-1', 'store-active-1', 'electricite']);

    const exec = audit.entries.find((e) => e.action === 'RAG_SQL_EXEC');
    expect(exec?.targetId).toBe('expenses');
  });

  it('le LLM de traduction ne reçoit jamais de SQL et est invité à produire un plan JSON', async () => {
    const plan = JSON.stringify({
      table: 'sales',
      columns: ['id'],
      filters: [],
      limit: 5,
    });
    const llm = new QueueLlmProvider([plan, 'Résumé FR.']);
    const executor = new RecordingExecutor([{ id: 's1' }]);
    const audit = new RecordingAuditSink();
    const service = makeService(llm, executor, audit);

    await service.ask(SCOPE, 'Liste des ventes', 'user-1');

    const translationPrompt = llm.prompts[0];
    expect(translationPrompt.system).toContain('PLAN DE REQUÊTE');
    expect(translationPrompt.system).toContain('Tu ne produis JAMAIS de SQL');
    expect(translationPrompt.language).toBe('fr');
  });
});

describe('extractJsonObject — cas limites', () => {
  it('extrait un objet JSON entouré de fences markdown', () => {
    const text = '```json\n{ "table": "sales", "columns": ["id"] }\n```';
    expect(extractJsonObject(text)).toEqual({ table: 'sales', columns: ['id'] });
  });

  it('extrait un objet JSON entouré de texte', () => {
    const text = 'Voici le plan : { "table": "sales" } merci.';
    expect(extractJsonObject(text)).toEqual({ table: 'sales' });
  });

  it('lève si le texte ne contient aucun objet JSON', () => {
    expect(() => extractJsonObject('aucun json ici')).toThrow();
    expect(() => extractJsonObject('')).toThrow();
  });
});
