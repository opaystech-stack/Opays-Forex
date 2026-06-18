import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('credit_payments')
@Index(['tenantId', 'creditId'])
export class CreditPaymentEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  creditId: string;

  @Column('integer')
  amountMinor: number;

  @Column({ type: 'varchar', nullable: true })
  method?: string | null;

  @CreateDateColumn()
  paidAt: Date;
}
