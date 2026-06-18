import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('employees')
@Index(['tenantId'])
export class EmployeeEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  name: string;

  @Column('varchar')
  position: string;

  @Column({ type: 'varchar', nullable: true })
  phone?: string | null;

  /** Magasin d'affectation (null = non affecté). */
  @Column({ type: 'varchar', nullable: true })
  storeId?: string | null;

  @Column({ type: 'integer', nullable: true })
  salaryMinor?: number | null;

  /** Taux de commission en points de base (250 = 2,5 %). */
  @Column({ type: 'integer', nullable: true })
  commissionRateBps?: number | null;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
