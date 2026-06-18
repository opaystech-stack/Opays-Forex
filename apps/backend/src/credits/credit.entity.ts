import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CreditStatus } from './domain/credit-math';

@Entity('credits')
@Index(['tenantId', 'customerId'])
export class CreditEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  customerId: string;

  @Column({ type: 'varchar', nullable: true })
  saleId?: string | null;

  @Column('varchar')
  currency: string;

  @Column('integer')
  principalMinor: number;

  @Column({ type: 'integer', default: 0 })
  paidMinor: number;

  /** Échéance au format ISO date (YYYY-MM-DD). */
  @Column('varchar')
  dueDate: string;

  @Column('varchar')
  status: CreditStatus;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
