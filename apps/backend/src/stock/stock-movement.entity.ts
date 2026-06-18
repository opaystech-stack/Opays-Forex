import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { MovementType } from './domain/valuation';

@Entity('stock_movements')
@Index(['tenantId', 'productId', 'seq'])
export class StockMovementEntity {
  /** Séquence auto-incrémentée garantissant l'ordre chronologique d'insertion (clé primaire). */
  @PrimaryGeneratedColumn()
  seq: number;

  /** Identifiant métier (UUID). */
  @Column({ type: 'varchar', unique: true })
  id: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  productId: string;

  /** Magasin concerné (null = non affecté / consolidé). */
  @Column({ type: 'varchar', nullable: true })
  storeId?: string | null;

  @Column('varchar')
  type: MovementType;

  /** Entier ; signé uniquement pour les ADJUSTMENT. */
  @Column('integer')
  quantity: number;

  /** Coût unitaire (plus petite unité) ; requis pour les entrées (IN). */
  @Column({ type: 'integer', nullable: true })
  unitCostMinor?: number | null;

  @Column({ type: 'varchar', nullable: true })
  reason?: string | null;

  /** Renseigné quand le mouvement provient d'une vente. */
  @Column({ type: 'varchar', nullable: true })
  saleId?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
