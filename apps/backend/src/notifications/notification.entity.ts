import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

export type NotificationKind =
  | 'SALE'
  | 'LOW_STOCK'
  | 'PAYMENT'
  | 'CREDIT_REMINDER'
  | 'DAILY_SUMMARY'
  | 'WHATSAPP_ORDER'
  | 'WHATSAPP_FOLLOWUP';

export type NotificationStatus = 'SENT' | 'FAILED';

/** Outbox des messages WhatsApp (trace de tout envoi). */
@Entity('whatsapp_messages')
@Index(['tenantId', 'createdAt'])
export class NotificationEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  toPhone: string;

  @Column('varchar')
  kind: NotificationKind;

  @Column('varchar')
  body: string;

  @Column('varchar')
  status: NotificationStatus;

  @Column({ type: 'varchar', nullable: true })
  relatedId?: string | null;

  @Column({ type: 'varchar', nullable: true })
  providerId?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
