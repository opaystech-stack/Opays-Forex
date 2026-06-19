import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('tenants')
export class TenantEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  name: string;

  /** Statut de plateforme géré par le Super Admin (ACTIVE par défaut). */
  @Column({ type: 'varchar', default: 'ACTIVE' })
  status: 'ACTIVE' | 'SUSPENDED';

  @CreateDateColumn()
  createdAt: Date;
}
