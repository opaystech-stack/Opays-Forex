import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * Origine d'un Document_Entreprise alimentant le RAG_Vectoriel.
 * - ONBOARDING : joint pendant le questionnaire de premier enregistrement (R12).
 * - RAG_IMPORT : importé par le Patron depuis l'écran d'import documentaire (R1).
 * - WHATSAPP   : reçu via une Image_WhatsApp_Entrante (R13/R14).
 */
export type DocumentSource = 'ONBOARDING' | 'RAG_IMPORT' | 'WHATSAPP';

/** Statut d'indexation d'un document. INDEXED = interrogeable par le RAG (R1.4). */
export type DocumentStatus = 'INDEXED';

/**
 * Document_Entreprise — métadonnées d'un document non structuré importé.
 *
 * Cloisonnement strict : `tenantId` (== Boss_ID) ET `storeId` sont NON NULS et portés par
 * chaque document. Index composite `(tenantId, storeId)` pour les requêtes filtrées (R1.6, R5).
 */
@Entity('documents')
@Index(['tenantId', 'storeId'])
export class DocumentEntity {
  /** Identifiant métier (UUID), généré côté service. */
  @PrimaryColumn('varchar')
  id: string;

  /** Tenant propriétaire (== Boss_ID). Cloisonnement niveau 1. */
  @Column('varchar')
  tenantId: string;

  /** Boutique de rattachement. Cloisonnement niveau 2. */
  @Column('varchar')
  storeId: string;

  @Column('varchar')
  filename: string;

  /** application/pdf | image/png | image/jpeg (formats acceptés, R1.5). */
  @Column('varchar')
  mimeType: string;

  /** Taille du fichier en octets (entier) — utilisée pour le Quota_RAG (R2). */
  @Column('integer')
  sizeBytes: number;

  @Column('varchar')
  source: DocumentSource;

  @Column('varchar')
  status: DocumentStatus;

  @CreateDateColumn()
  createdAt: Date;
}
