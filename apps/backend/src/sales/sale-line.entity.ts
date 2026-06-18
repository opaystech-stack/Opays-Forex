import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { SaleEntity } from './sale.entity';

@Entity('sale_lines')
export class SaleLineEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @ManyToOne(() => SaleEntity, (sale) => sale.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'saleId' })
  sale: SaleEntity;

  @Column('varchar')
  saleId: string;

  @Column('varchar')
  productId: string;

  @Column('integer')
  quantity: number;

  @Column('integer')
  unitPriceMinor: number;

  @Column('integer')
  lineDiscountMinor: number;

  @Column('integer')
  lineTotalMinor: number;
}
