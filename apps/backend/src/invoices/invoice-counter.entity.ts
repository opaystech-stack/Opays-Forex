import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Compteur de numérotation séquentielle des factures, par tenant. */
@Entity('invoice_counters')
export class InvoiceCounterEntity {
  @PrimaryColumn('varchar')
  tenantId: string;

  @Column({ type: 'integer', default: 0 })
  lastNumber: number;
}
