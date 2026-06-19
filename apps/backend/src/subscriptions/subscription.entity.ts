import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Abonnement d'un tenant. Absence de ligne ⇒ plan par défaut (cf. DEFAULT_PLAN_CODE). */
@Entity('subscriptions')
export class SubscriptionEntity {
  @PrimaryColumn('varchar')
  tenantId: string;

  @Column('varchar')
  planCode: string;

  @Column({ type: 'varchar', default: 'ACTIVE' })
  status: 'ACTIVE' | 'SUSPENDED';

  @Column({ type: 'datetime' })
  startedAt: Date;

  @Column({ type: 'datetime', nullable: true })
  currentPeriodEnd?: Date | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
