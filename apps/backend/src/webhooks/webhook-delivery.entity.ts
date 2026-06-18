import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

export type WebhookDeliveryStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

@Entity('webhook_deliveries')
@Index(['tenantId', 'createdAt'])
export class WebhookDeliveryEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  subscriptionId: string;

  @Column('varchar')
  event: string;

  @Column('simple-json')
  payload: Record<string, unknown>;

  @Column('varchar')
  status: WebhookDeliveryStatus;

  @Column({ type: 'integer', default: 0 })
  attempts: number;

  @Column({ type: 'varchar', nullable: true })
  lastError?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
