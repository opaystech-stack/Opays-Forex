import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export type TenantSector =
  | 'BOUTIQUE'
  | 'RESTAURANT'
  | 'PHARMACIE'
  | 'QUINCAILLERIE'
  | 'GROSSISTE'
  | 'DETAILLANT'
  | 'DEPOT'
  | 'ALIMENTATION';

@Entity('tenants')
export class TenantEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  name: string;

  /** Profil sectoriel du tenant — pilote l'adaptation sémantique ADR-012. */
  @Column({ type: 'varchar', nullable: true })
  sector?: TenantSector;

  /** Statut de plateforme géré par le Super Admin (ACTIVE par défaut). */
  @Column({ type: 'varchar', default: 'ACTIVE' })
  status: 'ACTIVE' | 'SUSPENDED';

  @CreateDateColumn()
  createdAt: Date;
}
