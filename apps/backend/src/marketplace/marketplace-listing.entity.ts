import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('marketplace_listings')
@Index(['active'])
export class MarketplaceListingEntity {
  @PrimaryColumn('varchar')
  id: string;

  /** Tenant vendeur (propriétaire de l'offre). */
  @Column('varchar')
  sellerTenantId: string;

  @Column('varchar')
  productName: string;

  @Column({ type: 'varchar', nullable: true })
  description?: string | null;

  @Column('integer')
  unitPriceMinor: number;

  @Column('varchar')
  currency: string;

  @Column({ type: 'integer', default: 1 })
  minQuantity: number;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
