import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

export type MarketplaceOrderStatus = 'PLACED' | 'ACCEPTED' | 'SHIPPED' | 'CANCELLED';

@Entity('marketplace_orders')
@Index(['buyerTenantId'])
@Index(['sellerTenantId'])
export class MarketplaceOrderEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  buyerTenantId: string;

  @Column('varchar')
  sellerTenantId: string;

  @Column('varchar')
  listingId: string;

  @Column('varchar')
  productName: string;

  @Column('integer')
  quantity: number;

  @Column('integer')
  unitPriceMinor: number;

  @Column('integer')
  totalMinor: number;

  @Column('varchar')
  currency: string;

  @Column('varchar')
  status: MarketplaceOrderStatus;

  @CreateDateColumn()
  createdAt: Date;
}
