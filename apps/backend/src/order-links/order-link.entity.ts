import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/** Lien de commande public partageable (ex. via WhatsApp) pour un produit. */
@Entity('order_links')
@Index(['tenantId'])
export class OrderLinkEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  productId: string;

  @Column('varchar')
  productName: string;

  @Column('integer')
  unitPriceMinor: number;

  @Column('varchar')
  currency: string;

  @Column({ type: 'boolean', default: true })
  active: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
