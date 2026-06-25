import type { MigrationInterface, QueryRunner } from 'typeorm';
import { EMBEDDING_DIMENSIONS } from '../entities/embedding-chunk.entity';

/**
 * Migration PostgreSQL de la couche intelligence (RAG / OCR / multi-boutiques).
 *
 * Cette migration porte UNIQUEMENT les éléments spécifiques à PostgreSQL + PGVector qui ne sont
 * pas exprimables via le `synchronize` portable utilisé en dev/test (SQLite/sql.js) :
 *   1. activation de l'extension `vector` (PGVector) ;
 *   2. typage réel de `embedding_chunks.embedding` en `vector(N)` ;
 *   3. index vectoriel IVFFlat (recherche par similarité cosinus) ;
 *   4. typage `jsonb` des colonnes JSON (cloisonnement + parsing robuste) ;
 *   5. index composites `(tenant_id, store_id)` pour les requêtes cloisonnées ;
 *   6. renforcement append-only du `audit_log` (REVOKE UPDATE/DELETE).
 *
 * En dev/test, les tables et colonnes de base sont créées par les entités TypeORM (`synchronize`),
 * sans extension ni type pgvector. Cette migration ne s'exécute donc qu'en production PostgreSQL
 * (DB_TYPE=postgres, DB_SYNCHRONIZE=false).
 *
 * Sécurité : aucune valeur dynamique n'est interpolée hormis la dimension d'embedding (constante
 * applicative entière), conformément à la règle « requêtes paramétrées / pas de concaténation ».
 */
export class IntelligenceLayerPgvector1733000000000 implements MigrationInterface {
  name = 'IntelligenceLayerPgvector1733000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Extension PGVector (Magasin_Vectoriel).
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector;`);

    // 2. Colonne embedding réelle en vector(N). La dimension est une constante entière de
    //    l'application (jamais une entrée utilisateur).
    const dim = Number(EMBEDDING_DIMENSIONS);
    if (!Number.isInteger(dim) || dim <= 0) {
      throw new Error('EMBEDDING_DIMENSIONS doit être un entier positif');
    }
    await queryRunner.query(
      `ALTER TABLE "embedding_chunks" ALTER COLUMN "embedding" TYPE vector(${dim}) USING NULL;`,
    );

    // 3. Index vectoriel IVFFlat (similarité cosinus) pour la recherche sémantique.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_embedding_chunks_vector"
         ON "embedding_chunks" USING ivfflat ("embedding" vector_cosine_ops)
         WITH (lists = 100);`,
    );

    // 4. Colonnes JSON en jsonb (parsing robuste + indexation possible).
    await queryRunner.query(
      `ALTER TABLE "stock_feed_drafts" ALTER COLUMN "items" TYPE jsonb USING "items"::jsonb;`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_log" ALTER COLUMN "scope" TYPE jsonb USING "scope"::jsonb;`,
    );

    // 5. Index composites de cloisonnement (tenant_id, store_id).
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_documents_tenant_store"
         ON "documents" ("tenantId", "storeId");`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_embedding_chunks_tenant_store"
         ON "embedding_chunks" ("tenantId", "storeId");`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_stock_feed_drafts_tenant_store"
         ON "stock_feed_drafts" ("tenantId", "storeId");`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_confirmation_links_tenant_store"
         ON "confirmation_links" ("tenantId", "storeId");`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_audit_log_tenant" ON "audit_log" ("tenantId");`,
    );

    // 6. Append-only : interdire UPDATE/DELETE sur audit_log au rôle applicatif.
    //    `current_user` est le rôle exécutant la migration (== rôle applicatif en déploiement).
    await queryRunner.query(`REVOKE UPDATE, DELETE ON "audit_log" FROM current_user;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`GRANT UPDATE, DELETE ON "audit_log" TO current_user;`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_log_tenant";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_confirmation_links_tenant_store";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_stock_feed_drafts_tenant_store";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_embedding_chunks_tenant_store";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_documents_tenant_store";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_embedding_chunks_vector";`);
    await queryRunner.query(
      `ALTER TABLE "audit_log" ALTER COLUMN "scope" TYPE text USING "scope"::text;`,
    );
    await queryRunner.query(
      `ALTER TABLE "stock_feed_drafts" ALTER COLUMN "items" TYPE text USING "items"::text;`,
    );
    await queryRunner.query(
      `ALTER TABLE "embedding_chunks" ALTER COLUMN "embedding" TYPE text USING NULL;`,
    );
  }
}
