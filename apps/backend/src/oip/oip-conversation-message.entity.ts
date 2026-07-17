import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

/**
 * Message de conversation OIP par marchand (from / tenantId).
 *
 * Permet de conserver le contexte du dialogue pour le routage sémantique
 * (slot-filling multi-tours). Persisté en SQLite (dev/test) ou Postgres (prod)
 * via la configuration TypeORM existante — aucune table dédiée hors schéma.
 */
@Entity('oip_conversation_messages')
@Index(['tenantId', 'from', 'createdAt'])
export class OipConversationMessageEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  tenantId: string;

  /** Numéro WhatsApp expéditeur (clé de conversation). */
  @Column('varchar')
  from: string;

  /** 'user' = marchand, 'assistant' = OIP. */
  @Column('varchar')
  role: 'user' | 'assistant';

  @Column('text')
  content: string;

  /** Skill déclenchée (si connue), pour le suivi. */
  @Column({ type: 'varchar', nullable: true })
  skillId?: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
