import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('products')
@Index(['tenantId', 'sku'], { unique: true })
export class ProductEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  sku: string;

  @Column('varchar')
  name: string;

  @Column({ type: 'varchar', nullable: true })
  description?: string | null;

  @Column({ type: 'varchar', nullable: true })
  category?: string | null;

  @Column('integer')
  sellingPriceMinor: number;

  @Column({ type: 'varchar', default: 'USD' })
  currency: string;

  @Column({ type: 'varchar', nullable: true })
  barcode?: string | null;

  @Column({ type: 'integer', default: 0 })
  lowStockThreshold: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
