import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
import { CoverageType } from './domain/insurance-math';

export type PolicyStatus = 'QUOTED' | 'ACTIVE' | 'LAPSED' | 'CANCELLED';

@Entity('insurance_policies')
@Index(['tenantId'])
export class InsurancePolicyEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  productCode: string;

  @Column('varchar')
  coverageType: CoverageType;

  @Column('varchar')
  currency: string;

  @Column('integer')
  insuredAmountMinor: number;

  @Column('integer')
  premiumMinor: number;

  @Column('integer')
  termDays: number;

  /** Dates au format ISO (YYYY-MM-DD). */
  @Column('varchar')
  startDate: string;

  @Column('varchar')
  endDate: string;

  @Column('varchar')
  status: PolicyStatus;

  @CreateDateColumn()
  createdAt: Date;
}
