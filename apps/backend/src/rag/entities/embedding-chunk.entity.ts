import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * Dimension des Embeddings stockés dans le Magasin_Vectoriel.
 *
 * Doit correspondre au modèle d'embedding servi par `assistant-service`. La colonne PGVector
 * `embedding vector(N)` est créée avec cette dimension par la migration PostgreSQL dédiée
 * (`*-IntelligenceLayerPgvector.ts`). En dev/test (SQLite/sql.js), l'embedding est stocké en
 * texte JSON portable (aucune extension pgvector requise).
 */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Transforme un vecteur d'embedding entre sa représentation applicative (`number[]`) et son
 * stockage portable.
 *
 * - À l'écriture : sérialise en JSON (`[0.1,0.2,...]`).
 * - À la lecture : tolère soit le JSON (dev SQLite), soit la représentation texte de pgvector
 *   (`[0.1,0.2,...]`, qui est également du JSON valide) — aucun cast non vérifié.
 */
export const embeddingTransformer = {
  to(value: number[] | null | undefined): string | null {
    if (value == null) {
      return null;
    }
    return JSON.stringify(value);
  },
  from(value: string | number[] | null | undefined): number[] | null {
    if (value == null) {
      return null;
    }
    if (Array.isArray(value)) {
      return value;
    }
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || !parsed.every((n) => typeof n === 'number')) {
      throw new Error('Embedding stocké invalide : un tableau de nombres était attendu');
    }
    return parsed as number[];
  },
};

/**
 * Embedding d'un Chunk de Document_Entreprise — composant du Magasin_Vectoriel (PGVector).
 *
 * Cloisonnement strict : `tenantId` (niveau 1) ET `storeId` (niveau 2) sont NON NULS et égaux à
 * ceux du document source (R1.3, R1.6). Index composite `(tenantId, storeId)` pour la recherche
 * cloisonnée ; l'index vectoriel (IVFFlat/HNSW) sur `embedding` est créé par la migration
 * PostgreSQL dédiée.
 */
@Entity('embedding_chunks')
@Index(['tenantId', 'storeId'])
export class EmbeddingChunkEntity {
  /** Identifiant métier (UUID). */
  @PrimaryColumn('varchar')
  id: string;

  /** Document_Entreprise source. */
  @Column('varchar')
  documentId: string;

  /** Cloisonnement niveau 1 (== Boss_ID). */
  @Column('varchar')
  tenantId: string;

  /** Cloisonnement niveau 2. */
  @Column('varchar')
  storeId: string;

  @Column('text')
  chunkText: string;

  /**
   * Embedding du chunk. En production : colonne PGVector `vector(N)` (voir migration). En
   * dev/test : texte JSON. Le transformer garantit une (dé)sérialisation typée et validée.
   */
  @Column({ type: 'text', nullable: true, transformer: embeddingTransformer })
  embedding: number[] | null;

  @CreateDateColumn()
  createdAt: Date;
}
