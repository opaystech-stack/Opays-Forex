import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

@Entity('api_keys')
@Index(['tenantId'])
export class ApiKeyEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  name: string;

  @Column('varchar')
  prefix: string;

  @Index({ unique: true })
  @Column('varchar')
  keyHash: string;

  @Column({ type: 'boolean', default: false })
  revoked: boolean;

  @Column({ type: 'datetime', nullable: true })
  lastUsedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
