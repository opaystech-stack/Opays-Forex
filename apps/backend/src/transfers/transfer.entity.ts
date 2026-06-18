import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

export type TransferStatus = 'PENDING' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

@Entity('transfers')
@Index(['tenantId'])
export class TransferEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  productId: string;

  @Column('varchar')
  fromStoreId: string;

  @Column('varchar')
  toStoreId: string;

  @Column('integer')
  quantity: number;

  /** Coût unitaire moyen figé à l'expédition. */
  @Column({ type: 'integer', nullable: true })
  unitCostMinor?: number | null;

  @Column('varchar')
  status: TransferStatus;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'datetime', nullable: true })
  shippedAt?: Date | null;

  @Column({ type: 'datetime', nullable: true })
  receivedAt?: Date | null;

  @Column({ type: 'datetime', nullable: true })
  cancelledAt?: Date | null;
}
