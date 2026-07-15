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

  /** Mode de vente : GROS (en gros uniquement), DETAIL (détail uniquement), MIXTE (les deux). */
  @Column({ type: 'varchar', default: 'DETAIL' })
  sellingMode: 'GROS' | 'DETAIL' | 'MIXTE';

  /** Unité de gros : Carton, Sac, Palette, etc. */
  @Column({ type: 'varchar', nullable: true })
  wholesaleUnit?: string | null;

  /** Unité de détail : Bouteille, Sachet, Pièce, etc. */
  @Column({ type: 'varchar', nullable: true })
  retailUnit?: string | null;

  /** Nombre d'unités de détail contenues dans une unité de gros (ex: 24 bouteilles/carton). */
  @Column({ type: 'integer', default: 1 })
  conversionFactor: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
