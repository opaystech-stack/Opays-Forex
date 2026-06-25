import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Idempotence du webhook WhatsApp entrant (R13.3).
 *
 * Le `messageId` fourni par WhatsApp est la clé primaire : un message déjà traité ne crée pas de
 * traitement en double. `tenantId` est nullable car l'expéditeur peut être inconnu (R13.5), auquel
 * cas l'événement est ignoré et journalisé dans le Journal_Audit.
 */
@Entity('whatsapp_inbound_messages')
export class WhatsAppInboundMessageEntity {
  /** Identifiant de message fourni par WhatsApp (clé d'idempotence). */
  @PrimaryColumn('varchar')
  messageId: string;

  /** Tenant identifié via le numéro expéditeur ; `null` si expéditeur inconnu. */
  @Column({ type: 'varchar', nullable: true })
  tenantId?: string | null;

  @Column({ type: 'datetime' })
  processedAt: Date;
}
