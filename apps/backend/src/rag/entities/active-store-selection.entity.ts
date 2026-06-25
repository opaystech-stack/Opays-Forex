import { Column, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Boutique_Active sélectionnée par un Commercant — persistance de l'`active_store_id` (R6.2).
 *
 * La sélection est scopée par `(tenantId, userId)` : chaque utilisateur d'un Tenant conserve sa
 * propre Boutique_Active. Le couple sert de clé primaire composite, garantissant au plus une
 * sélection active par utilisateur et par Tenant.
 *
 * Cloisonnement : `tenantId` (== Boss_ID) est dérivé du JWT, jamais d'une entrée client. Une
 * sélection n'est persistée que pour une Boutique appartenant effectivement au Tenant
 * (`ActiveStoreService` rejette toute Boutique hors Tenant ou inexistante, fail-closed, R6.3).
 *
 * Note de câblage : cette entité n'est PAS enregistrée dans `rag.module.ts` par la présente
 * tâche. Son enregistrement (`TypeOrmModule.forFeature`) revient à la tâche de câblage 6.8/11.1.
 */
@Entity('active_store_selections')
@Index(['tenantId'])
export class ActiveStoreSelectionEntity {
  /** Tenant (== Boss_ID). Cloisonnement niveau 1, dérivé du JWT. */
  @PrimaryColumn('varchar')
  tenantId: string;

  /** Utilisateur (Patron ou employé) propriétaire de la sélection. */
  @PrimaryColumn('varchar')
  userId: string;

  /** Boutique_Active persistée — appartient toujours au Tenant (R6.2). */
  @Column('varchar')
  activeStoreId: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
