import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Role } from '../common/auth/roles.enum';

@Entity('users')
export class UserEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  name: string;

  @Index({ unique: true })
  @Column('varchar')
  phone: string;

  @Index({ unique: true, where: '"googleId" IS NOT NULL' })
  @Column({ type: 'varchar', nullable: true })
  googleId: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column('varchar')
  passwordHash: string;

  @Column('varchar')
  role: Role;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
