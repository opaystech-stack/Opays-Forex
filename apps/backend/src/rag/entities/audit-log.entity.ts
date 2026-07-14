import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * Actions sensibles consignées dans le Journal_Audit (R5, R15, R18).
 *
 * - RAG_QUERY            : Requete_IA documentaire ou structurée + son périmètre de cloisonnement.
 * - DOC_IMPORT           : import d'un Document_Entreprise.
 * - RAG_SQL_EXEC         : exécution d'une requête RAG_Structurel.
 * - STOCK_IN_CONFIRM     : confirmation de Mouvement_Stock_IN (mobile / Lien_Confirmation).
 * - CROSS_TENANT_DENIED  : tentative d'accès cross-tenant ou cross-store refusée.
 * - LEAK_SUPPRESSED      : Reponse_IA supprimée car contenant des données hors périmètre.
 * - WHATSAPP_IGNORED     : Image_WhatsApp_Entrante ignorée (expéditeur inconnu).
 * - EXPENSE_VALIDATED    : validation d'une Depense par le Comptable (qui, quoi, quand — R8.3).
 * - EXPENSE_CREATED      : création d'une Depense saisie depuis le bureau (desktop).
 */
export type AuditAction =
  | 'RAG_QUERY'
  | 'DOC_IMPORT'
  | 'RAG_SQL_EXEC'
  | 'STOCK_IN_CONFIRM'
  | 'CROSS_TENANT_DENIED'
  | 'LEAK_SUPPRESSED'
  | 'WHATSAPP_IGNORED'
  | 'EXPENSE_VALIDATED'
  | 'EXPENSE_CREATED';

/**
 * Instantané sérialisé du périmètre de Cloisonnement d'une Requete_IA.
 *
 * Forme JSON typée et documentée. NE CONTIENT JAMAIS de secret ni de token (steering sécurité) —
 * uniquement des identifiants de cloisonnement et des indicateurs de portée.
 */
export interface AuditScopeSnapshot {
  tenantId: string;
  role?: string;
  activeStoreId?: string;
  allowedStoreIds?: string[];
  consolidated?: boolean;
}

/**
 * Journal_Audit — registre immuable « qui, quoi, quand » des actions sensibles.
 *
 * APPEND-ONLY : aucune route applicative de mise à jour ou de suppression n'existe. Les
 * enregistrements ne sont jamais modifiés après insertion (R15.4, R18.5). En PostgreSQL, des
 * privilèges restreints (REVOKE UPDATE/DELETE) renforcent cette garantie au niveau base — voir la
 * migration dédiée.
 */
@Entity('audit_log')
@Index(['tenantId'])
export class AuditLogEntity {
  /** Identifiant métier (UUID). */
  @PrimaryColumn('varchar')
  id: string;

  /** Tenant concerné (== Boss_ID). */
  @Column('varchar')
  tenantId: string;

  /** Auteur de l'action (identifiant utilisateur). */
  @Column('varchar')
  actorId: string;

  @Column('varchar')
  action: AuditAction;

  /** Périmètre de cloisonnement sérialisé (sans secret). JSON typé `AuditScopeSnapshot`. */
  @Column({ type: 'simple-json', nullable: true })
  scope?: AuditScopeSnapshot | null;

  /** Cible optionnelle (documentId, draftId, token masqué, etc.). */
  @Column({ type: 'varchar', nullable: true })
  targetId?: string | null;

  /** Horodatage serveur de l'événement. */
  @CreateDateColumn()
  at: Date;
}
