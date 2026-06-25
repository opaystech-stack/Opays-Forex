import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  RagSqlExecutor,
  SqlRow,
} from './rag-structured.service';
import { ValidatedQuery } from './sql-plan.validator';

/**
 * `TypeOrmRagSqlExecutor` — implémentation de production du `RagSqlExecutor` (tâche 6.5).
 *
 * Exécute la `ValidatedQuery` (SQL `SELECT` en lecture seule, paramétré et déjà cloisonné par le
 * `SqlPlanValidator`) via `DataSource.query(sql, params)`. Les valeurs sont transmises
 * EXCLUSIVEMENT comme paramètres liés (`$1`, `$2`, ...) — jamais de concaténation (R4.3, 18.6).
 *
 * Le cloisonnement `tenant_id` + `active_store_id` est déjà incorporé dans `query.params[0]` et
 * `query.params[1]` par le validateur : cet exécuteur ne fait que relayer la requête telle quelle.
 *
 * @Injectable : enregistré sous le token `RAG_SQL_EXECUTOR` lors de l'intégration (6.8/11.1).
 */
@Injectable()
export class TypeOrmRagSqlExecutor implements RagSqlExecutor {
  constructor(private readonly dataSource: DataSource) {}

  async run(query: ValidatedQuery): Promise<SqlRow[]> {
    const rows = await this.dataSource.query(query.sql, [...query.params]);
    return Array.isArray(rows) ? (rows as SqlRow[]) : [];
  }
}
