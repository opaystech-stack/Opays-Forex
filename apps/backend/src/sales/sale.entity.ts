import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryColumn,
} from 'typeorm';
import { SaleLineEntity } from './sale-line.entity';

@Entity('sales')
@Index(['tenantId'])
export class SaleEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column({ type: 'varchar', nullable: true })
  storeId?: string | null;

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

  @OneToMany(() => SaleLineEntity, (line) => line.sale, {
    cascade: true,
    eager: true,
  })
  lines: SaleLineEntity[];

  @CreateDateColumn()
  createdAt: Date;
}
