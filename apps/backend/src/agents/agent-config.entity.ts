import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('agent_configs')
export class AgentConfigEntity {
  @PrimaryColumn('varchar')
  tenantId: string;

  @PrimaryColumn('varchar')
  agentKey: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @UpdateDateColumn()
  updatedAt: Date;
}
