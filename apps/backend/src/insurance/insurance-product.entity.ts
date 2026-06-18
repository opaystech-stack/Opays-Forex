import { Column, Entity, PrimaryColumn } from 'typeorm';
import { CoverageType } from './domain/insurance-math';

/** Catalogue d'assurance (global, lecture seule) — seedé au démarrage. */
@Entity('insurance_products')
export class InsuranceProductEntity {
  @PrimaryColumn('varchar')
  code: string;

  @Column('varchar')
  name: string;

  @Column('varchar')
  coverageType: CoverageType;

  @Column('varchar')
  currency: string;

  @Column('integer')
  baseRateMicro: number;

  @Column('integer')
  minPremiumMinor: number;

  @Column({ type: 'boolean', default: true })
  active: boolean;
}
