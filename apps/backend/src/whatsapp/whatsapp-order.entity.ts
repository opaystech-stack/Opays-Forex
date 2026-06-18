import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MatchedItem } from './domain/order-parser';

export type WhatsAppOrderStatus = 'DRAFT' | 'CONFIRMED' | 'CANCELLED';

@Entity('whatsapp_orders')
@Index(['tenantId', 'status'])
export class WhatsAppOrderEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  customerPhone: string;

  @Column('varchar')
  rawMessage: string;

  @Column('simple-json')
  items: MatchedItem[];

  @Column('varchar')
  currency: string;

  @Column('integer')
  totalMinor: number;

  @Column('varchar')
  status: WhatsAppOrderStatus;

  @Column({ type: 'varchar', nullable: true })
  saleId?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
