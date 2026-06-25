import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';
import type { ExpenseCategory } from './domain/expense-category';

/**
 * Transformateur de colonne `bigint`.
 *
 * PostgreSQL renvoie les `bigint` sous forme de chaîne (pour éviter toute perte de précision sur
 * les entiers 64 bits). Les montants des Depense (`amountMinor`) sont bornés à
 * 999 999 999 999 (< 2^53), donc convertibles sans perte vers `number`. Le transformateur
 * normalise la lecture en `number` et laisse l'écriture telle quelle.
 */
const bigintToNumber = {
  to: (value?: number | null): number | null | undefined => value,
  from: (value?: string | number | null): number | null | undefined => {
    if (value === null || value === undefined) {
      return value;
    }
    return typeof value === 'number' ? value : Number(value);
  },
};

/**
 * `ExpenseEntity` — table PostgreSQL `expenses` (design §B1).
 *
 * Réceptionne les Depense synchronisées depuis l'App_Mobile via `/sync/push` et persiste le
 * double étiquetage de Cloisonnement (`tenant_id`, `store_id`). Les montants sont des entiers
 * d'unités mineures (`amount_minor`, jamais de flottant — règle OHADA/finance).
 *
 * Index `(tenant_id, store_id, created_at)` : accélère les lectures cloisonnées par
 * Boutique_Active et les agrégats de rentabilité par période.
 */
@Entity('expenses')
@Index(['tenantId', 'storeId', 'createdAt'])
export class ExpenseEntity {
  @PrimaryColumn('varchar')
  id: string;

  /** Cloisonnement niveau 1 — Tenant (== Boss_ID), issu du token, jamais d'une entrée client. */
  @Column('varchar')
  tenantId: string;

  /** Cloisonnement niveau 2 — Boutique_Active à laquelle la Depense est rattachée. */
  @Column('varchar')
  storeId: string;

  /** Montant en entier d'unités mineures (`bigint`, 1..999 999 999 999). */
  @Column({ type: 'bigint', transformer: bigintToNumber })
  amountMinor: number;

  /** Code de devise de la Depense (sous-ensemble { USD, CDF }). */
  @Column('varchar')
  currency: string;

  /** Categorie_Depense (ensemble fermé). */
  @Column('varchar')
  category: ExpenseCategory;

  /** Description libre, au plus 280 caractères. */
  @Column({ type: 'varchar', length: 280, nullable: true })
  description?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
