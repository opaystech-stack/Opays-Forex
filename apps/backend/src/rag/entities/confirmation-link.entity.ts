import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * Lien_Confirmation — lien unique et à usage contrôlé permettant de confirmer un
 * Brouillon_Alimentation issu d'une Image_WhatsApp_Entrante (R14).
 *
 * Invariant d'usage unique : `usedAt` passe de `null` (non utilisé) à une date AU PLUS UNE FOIS.
 * Une seconde confirmation est refusée et ne crée aucun Mouvement_Stock_IN en double (R14.5).
 *
 * Sécurité : `token` est opaque et aléatoire (UUID / aléa cryptographique). Il ne doit jamais
 * être journalisé (steering sécurité — aucun secret/token dans les logs).
 *
 * Cloisonnement strict : `tenantId` ET `storeId` non nuls + index composite.
 */
@Entity('confirmation_links')
@Index(['tenantId', 'storeId'])
export class ConfirmationLinkEntity {
  /** Jeton opaque aléatoire — clé primaire. */
  @PrimaryColumn('varchar')
  token: string;

  /** Brouillon_Alimentation associé (relation 1↔1). */
  @Column('varchar')
  draftId: string;

  /** Tenant (== Boss_ID). Cloisonnement niveau 1. */
  @Column('varchar')
  tenantId: string;

  /** Boutique de rattachement. Cloisonnement niveau 2. */
  @Column('varchar')
  storeId: string;

  /** `null` = non utilisé ; une date = verrouillé (usage unique, R14.5). */
  @Column({ type: 'datetime', nullable: true })
  usedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
