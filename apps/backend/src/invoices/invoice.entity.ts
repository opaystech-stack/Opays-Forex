import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

@Entity('invoices')
@Index(['tenantId', 'number'], { unique: true })
export class InvoiceEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  number: string;

  @Column('varchar')
  saleId: string;

  @Column({ type: 'varchar', nullable: true })
  customerId?: string | null;

  @Column('varchar')
  currency: string;

  @Column('integer')
  subtotalMinor: number;

  @Column('integer')
  discountMinor: number;

  @Column('integer')
  totalMinor: number;

  @CreateDateColumn()
  issuedAt: Date;
}
