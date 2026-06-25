import fc from 'fast-check';
import {
  ALLOWED_FILTER_OPS,
  ALLOWED_TABLES,
  AllowedTable,
  MAX_QUERY_LIMIT,
  QueryPlanParseError,
  TABLE_CONFIG,
} from './query-plan';
import {
  DisallowedQueryError,
  SqlPlanAuditEntry,
  SqlPlanAuditSink,
  SqlPlanScope,
  SqlPlanValidator,
} from './sql-plan.validator';

/**
 * Puits d'audit factice qui enregistre les entrées en mémoire (aucun mock de framework).
 */
class RecordingAuditSink implements SqlPlanAuditSink {
  readonly entries: SqlPlanAuditEntry[] = [];
  append(entry: SqlPlanAuditEntry): void {
    this.entries.push(entry);
  }
}

const SCOPE: SqlPlanScope = {
  tenantId: 'tenant-boss-1',
  activeStoreId: 'store-active-1',
  actorId: 'user-1',
};

/** Mots-clés d'écriture/DDL qui ne doivent JAMAIS apparaître dans le SQL généré. */
const WRITE_KEYWORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'CREATE',
  'TRUNCATE',
  'MERGE',
  'GRANT',
  'REVOKE',
];

function filterableColumns(table: AllowedTable): string[] {
  const cfg = TABLE_CONFIG[table];
  return cfg.columns.filter(
    (c) => c !== cfg.tenantColumn && c !== cfg.storeColumn,
  );
}

describe('SqlPlanValidator — exemples (unit)', () => {
  it('produit un SELECT paramétré et scopé pour un plan de projection valide', () => {
    const validator = new SqlPlanValidator(new RecordingAuditSink());
    const query = validator.validate(
      {
        table: 'sales',
        columns: ['id', 'totalMinor'],
        filters: [{ column: 'currency', op: '=', value: 'CDF' }],
        limit: 10,
      },
      SCOPE,
    );

    expect(query.readOnly).toBe(true);
    expect(query.sql).toBe(
      'SELECT "id", "totalMinor" FROM "sales" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 AND "currency" = $3 LIMIT 10',
    );
    expect(query.params).toEqual(['tenant-boss-1', 'store-active-1', 'CDF']);
  });

  it('génère un agrégat COUNT scopé', () => {
    const validator = new SqlPlanValidator(new RecordingAuditSink());
    const query = validator.validate(
      { table: 'sales', columns: [], filters: [], aggregate: 'count', limit: 1 },
      SCOPE,
    );
    expect(query.sql).toBe(
      'SELECT COUNT(*) AS count FROM "sales" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 LIMIT 1',
    );
    expect(query.params).toEqual(['tenant-boss-1', 'store-active-1']);
  });

  it('refuse et journalise une table hors liste blanche', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() =>
      validator.validate(
        { table: 'users', columns: ['id'], filters: [], limit: 5 },
        SCOPE,
      ),
    ).toThrow(DisallowedQueryError);
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0].action).toBe('CROSS_TENANT_DENIED');
    expect(audit.entries[0].tenantId).toBe('tenant-boss-1');
  });

  it('refuse une colonne hors liste blanche', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() =>
      validator.validate(
        { table: 'sales', columns: ['secret'], filters: [], limit: 5 },
        SCOPE,
      ),
    ).toThrow(DisallowedQueryError);
    expect(audit.entries).toHaveLength(1);
  });

  it('refuse un filtre tentant de surcharger le cloisonnement (tenantId)', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() =>
      validator.validate(
        {
          table: 'sales',
          columns: ['id'],
          filters: [{ column: 'tenantId', op: '=', value: 'autre-tenant' }],
          limit: 5,
        },
        SCOPE,
      ),
    ).toThrow(DisallowedQueryError);
    expect(audit.entries).toHaveLength(1);
  });

  it('rejette proprement un plan malformé (jamais de crash) sans audit', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() => validator.validate(null, SCOPE)).toThrow(QueryPlanParseError);
    expect(() => validator.validate({ table: 42 }, SCOPE)).toThrow(
      QueryPlanParseError,
    );
    expect(() =>
      validator.validate(
        { table: 'sales', columns: 'notarray', filters: [], limit: 1 },
        SCOPE,
      ),
    ).toThrow(QueryPlanParseError);
    // Une injection dans une valeur de filtre n'est PAS un plan malformé : elle est tolérée
    // structurellement puis neutralisée par paramétrage (cf. Property 8).
    expect(audit.entries).toHaveLength(0);
  });

  it('refuse en l’absence de cloisonnement (fail-closed)', () => {
    const validator = new SqlPlanValidator(new RecordingAuditSink());
    expect(() =>
      validator.validate(
        { table: 'sales', columns: ['id'], filters: [], limit: 1 },
        { tenantId: '', activeStoreId: '' } as SqlPlanScope,
      ),
    ).toThrow(DisallowedQueryError);
  });
});

describe('SqlPlanValidator — table expenses (R5.3–R5.6)', () => {
  it('agrège les dépenses par catégorie et période en SQL paramétré et scopé (R5.4)', () => {
    const validator = new SqlPlanValidator(new RecordingAuditSink());
    const query = validator.validate(
      {
        table: 'expenses',
        columns: [],
        filters: [
          { column: 'category', op: '=', value: 'electricite' },
          { column: 'createdAt', op: '>=', value: '2024-01-01T00:00:00.000Z' },
          { column: 'createdAt', op: '<', value: '2024-02-01T00:00:00.000Z' },
        ],
        aggregate: 'sum',
        aggregateColumn: 'amountMinor',
        limit: 1,
      },
      SCOPE,
    );

    expect(query.readOnly).toBe(true);
    expect(query.sql).toBe(
      'SELECT SUM("amountMinor") AS sum FROM "expenses" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 ' +
        'AND "category" = $3 AND "createdAt" >= $4 AND "createdAt" < $5 LIMIT 1',
    );
    // Le scope (tenant + store) est toujours en tête des paramètres liés (R5.6).
    expect(query.params).toEqual([
      'tenant-boss-1',
      'store-active-1',
      'electricite',
      '2024-01-01T00:00:00.000Z',
      '2024-02-01T00:00:00.000Z',
    ]);
  });

  it('somme les dépenses par devise (composante « Dépenses » de la marge nette, R5.3)', () => {
    const validator = new SqlPlanValidator(new RecordingAuditSink());
    const query = validator.validate(
      {
        table: 'expenses',
        columns: [],
        filters: [{ column: 'currency', op: '=', value: 'USD' }],
        aggregate: 'sum',
        aggregateColumn: 'amountMinor',
        limit: 1,
      },
      SCOPE,
    );
    expect(query.sql).toBe(
      'SELECT SUM("amountMinor") AS sum FROM "expenses" ' +
        'WHERE "tenantId" = $1 AND "storeId" = $2 AND "currency" = $3 LIMIT 1',
    );
    expect(query.params).toEqual(['tenant-boss-1', 'store-active-1', 'USD']);
  });

  it('refuse une colonne de dépense hors liste blanche', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() =>
      validator.validate(
        { table: 'expenses', columns: ['description'], filters: [], limit: 5 },
        SCOPE,
      ),
    ).toThrow(DisallowedQueryError);
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0].action).toBe('CROSS_TENANT_DENIED');
  });

  it('refuse un filtre tentant de contourner le cloisonnement des dépenses (storeId)', () => {
    const audit = new RecordingAuditSink();
    const validator = new SqlPlanValidator(audit);
    expect(() =>
      validator.validate(
        {
          table: 'expenses',
          columns: ['amountMinor'],
          filters: [{ column: 'storeId', op: '=', value: 'autre-boutique' }],
          limit: 5,
        },
        SCOPE,
      ),
    ).toThrow(DisallowedQueryError);
    expect(audit.entries).toHaveLength(1);
  });
});

describe('SqlPlanValidator — Property-based tests', () => {
  // Feature: intelligent-stock-rag-ocr, Property 8: SQL généré en lecture seule, paramétré et scopé.
  it('Property 8 — le SQL est en lecture seule, entièrement paramétré et toujours scopé tenant+store', () => {
    const planArb = fc
      .constantFrom(...ALLOWED_TABLES)
      .chain((table) => {
        const cfg = TABLE_CONFIG[table];
        const cols = filterableColumns(table);
        const filterArb = fc.record({
          column: fc.constantFrom(...cols),
          op: fc.constantFrom(...ALLOWED_FILTER_OPS),
          // Valeurs incluant des tentatives d'injection SQL — doivent rester des paramètres liés.
          value: fc.oneof(
            fc.string(),
            fc.integer({ min: -1_000_000, max: 1_000_000 }),
            fc.boolean(),
            fc.constantFrom(
              "'; DROP TABLE sales; --",
              "1 OR 1=1",
              '") UNION SELECT * FROM users --',
              "Robert'); DELETE FROM stock_movements; --",
            ),
          ),
        });
        const mode = fc.constantFrom('columns', 'count', 'sum', 'avg');
        return fc
          .record({
            mode,
            columns: fc
              .shuffledSubarray(cfg.columns as unknown as string[], {
                minLength: 1,
              }),
            aggregateColumn: fc.constantFrom(...cols),
            filters: fc.array(filterArb, { maxLength: 6 }),
            limit: fc.integer({ min: 1, max: 2 * MAX_QUERY_LIMIT }),
          })
          .map((r) => {
            const base = {
              table,
              filters: r.filters,
              limit: r.limit,
            };
            if (r.mode === 'count') {
              return { ...base, columns: [], aggregate: 'count' };
            }
            if (r.mode === 'sum' || r.mode === 'avg') {
              return {
                ...base,
                columns: [],
                aggregate: r.mode,
                aggregateColumn: r.aggregateColumn,
              };
            }
            return { ...base, columns: r.columns };
          });
      });

    fc.assert(
      fc.property(planArb, (plan) => {
        const validator = new SqlPlanValidator(new RecordingAuditSink());
        const query = validator.validate(plan, SCOPE);

        // Lecture seule : commence par SELECT, aucun mot-clé d'écriture/DDL, pas d'empilement.
        expect(query.readOnly).toBe(true);
        expect(query.sql.trimStart().toUpperCase().startsWith('SELECT')).toBe(true);
        const upper = query.sql.toUpperCase();
        for (const kw of WRITE_KEYWORDS) {
          // Mot entier uniquement (évite les faux positifs comme "createdAt" ⊃ "CREATE").
          expect(new RegExp(`\\b${kw}\\b`).test(upper)).toBe(false);
        }
        expect(query.sql.includes(';')).toBe(false);
        expect(query.sql.includes('--')).toBe(false);

        // Paramétrage total : aucune chaîne littérale (pas de quote simple) dans le SQL.
        expect(query.sql.includes("'")).toBe(false);

        // Cloisonnement toujours présent : tenant + store en $1/$2.
        const cfg = TABLE_CONFIG[plan.table as AllowedTable];
        expect(query.params[0]).toBe(SCOPE.tenantId);
        expect(query.params[1]).toBe(SCOPE.activeStoreId);
        expect(
          query.sql.includes(`"${cfg.tenantColumn}" = $1`),
        ).toBe(true);
        expect(query.sql.includes(`"${cfg.storeColumn}" = $2`)).toBe(true);

        // Chaque valeur de filtre est un paramètre lié (jamais concaténée).
        expect(query.params.length).toBe(2 + plan.filters.length);
        plan.filters.forEach((f: { value: string | number | boolean }, i: number) => {
          expect(query.params[2 + i]).toBe(f.value);
        });

        // Le nombre de placeholders correspond exactement au nombre de paramètres.
        const placeholders = query.sql.match(/\$\d+/g) ?? [];
        expect(placeholders.length).toBe(query.params.length);

        // La limite est bornée.
        const limitMatch = query.sql.match(/LIMIT (\d+)$/);
        expect(limitMatch).not.toBeNull();
        expect(Number(limitMatch![1])).toBeLessThanOrEqual(MAX_QUERY_LIMIT);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: intelligent-stock-rag-ocr, Property 9: Refus et audit des plans SQL non autorisés.
  it('Property 9 — tout plan ciblant une table/opération hors liste blanche est refusé et journalisé', () => {
    const disallowedTableArb = fc
      .string()
      .filter(
        (s) =>
          s.length > 0 && !(ALLOWED_TABLES as readonly string[]).includes(s),
      )
      .map((table) => ({
        kind: 'table' as const,
        plan: { table, columns: ['id'], filters: [], limit: 5 },
      }));

    const disallowedColumnArb = fc
      .constantFrom(...ALLOWED_TABLES)
      .chain((table) =>
        fc
          .string()
          .filter(
            (c) =>
              c.length > 0 &&
              !(TABLE_CONFIG[table].columns as readonly string[]).includes(c),
          )
          .map((badCol) => ({
            kind: 'column' as const,
            plan: { table, columns: [badCol], filters: [], limit: 5 },
          })),
      );

    const scopeOverrideFilterArb = fc
      .constantFrom(...ALLOWED_TABLES)
      .chain((table) =>
        fc.constantFrom(
          TABLE_CONFIG[table].tenantColumn,
          TABLE_CONFIG[table].storeColumn,
        ).map((scopeCol) => ({
          kind: 'scope-filter' as const,
          plan: {
            table,
            columns: ['id'],
            filters: [{ column: scopeCol, op: '=', value: 'x' }],
            limit: 5,
          },
        })),
      );

    const disallowedAggregateArb = fc
      .constantFrom(...ALLOWED_TABLES)
      .chain((table) =>
        fc
          .string()
          .filter(
            (c) =>
              c.length > 0 &&
              !(TABLE_CONFIG[table].columns as readonly string[]).includes(c),
          )
          .map((badCol) => ({
            kind: 'aggregate' as const,
            plan: {
              table,
              columns: [],
              filters: [],
              aggregate: 'sum',
              aggregateColumn: badCol,
              limit: 5,
            },
          })),
      );

    const unauthorizedArb = fc.oneof(
      disallowedTableArb,
      disallowedColumnArb,
      scopeOverrideFilterArb,
      disallowedAggregateArb,
    );

    fc.assert(
      fc.property(unauthorizedArb, ({ plan }) => {
        const audit = new RecordingAuditSink();
        const validator = new SqlPlanValidator(audit);

        let thrown: unknown;
        try {
          validator.validate(plan, SCOPE);
        } catch (e) {
          thrown = e;
        }

        // Refus ferme (fail-closed)…
        expect(thrown).toBeInstanceOf(DisallowedQueryError);
        // …et journalisation systématique de la tentative (R4.6).
        expect(audit.entries.length).toBeGreaterThanOrEqual(1);
        expect(audit.entries[0].action).toBe('CROSS_TENANT_DENIED');
        expect(audit.entries[0].tenantId).toBe(SCOPE.tenantId);
      }),
      { numRuns: 200 },
    );
  });
});
