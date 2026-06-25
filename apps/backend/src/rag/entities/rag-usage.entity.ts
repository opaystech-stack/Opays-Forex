import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Quota_RAG — volume documentaire cumulé par Tenant pour le RAG_Vectoriel (R2).
 *
 * `usedBytes` est l'agrégat des tailles des Document_Entreprise indexés. Le plafond dépend du
 * plan d'abonnement (Pro : 50 Mo ; Enterprise : illimité ; Gratuit : indisponible) et est
 * appliqué par `RagQuotaService` — il n'est pas stocké ici car il découle du plan courant.
 */
@Entity('rag_usage')
export class RagUsageEntity {
  /** Tenant (== Boss_ID). */
  @PrimaryColumn('varchar')
  tenantId: string;

  /** Volume cumulé en octets (entier, jamais négatif). */
  @Column({ type: 'integer', default: 0 })
  usedBytes: number;
}
