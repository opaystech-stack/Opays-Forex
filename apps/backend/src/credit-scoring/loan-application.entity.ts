import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

export type LoanApplicationStatus = 'SCORED' | 'APPROVED' | 'REJECTED' | 'DISBURSED';

@Entity('loan_applications')
@Index(['tenantId'])
export class LoanApplicationEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('integer')
  requestedAmountMinor: number;

  @Column('varchar')
  currency: string;

  @Column('integer')
  score: number;

  @Column('varchar')
  grade: string;

  @Column('integer')
  maxLoanMinor: number;

  @Column('integer')
  recommendedTermDays: number;

  @Column('varchar')
  status: LoanApplicationStatus;

  /** Facteurs explicables du score, sérialisés en JSON. */
  @Column('text')
  factorsJson: string;

  @CreateDateColumn()
  createdAt: Date;
}
