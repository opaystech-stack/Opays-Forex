import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stores')
@Index(['tenantId'])
@Index(['latitude', 'longitude'])
export class StoreEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  name: string;

  @Column({ type: 'varchar', nullable: true })
  location?: string | null;

  /** Latitude WGS84 (décimale). Requise pour le matching géospatial B2B2C. */
  @Column({ type: 'float', nullable: true })
  latitude?: number | null;

  /** Longitude WGS84 (décimale). Requise pour le matching géospatial B2B2C. */
  @Column({ type: 'float', nullable: true })
  longitude?: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
