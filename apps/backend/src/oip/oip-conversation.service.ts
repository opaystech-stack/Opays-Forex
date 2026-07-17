import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { OipConversationMessageEntity } from './oip-conversation-message.entity';

/**
 * Historique de conversation OIP par marchand (from / tenantId).
 *
 * Fournit le contexte du dialogue au routage sémantique (slot-filling multi-tours).
 * Persisté via TypeORM (SQLite dev/test, Postgres prod) — aucune dépendance externe.
 */
@Injectable()
export class OipConversationService {
  constructor(
    @InjectRepository(OipConversationMessageEntity)
    private readonly repo: Repository<OipConversationMessageEntity>,
  ) {}

  /** Ajoute un message à l'historique de la conversation (from, tenantId). */
  async append(
    tenantId: string,
    from: string,
    role: 'user' | 'assistant',
    content: string,
    skillId?: string | null,
  ): Promise<void> {
    await this.repo.save({
      id: randomUUID(),
      tenantId,
      from,
      role,
      content,
      skillId: skillId ?? null,
      createdAt: new Date(),
    });
  }

  /**
   * Renvoie les `limit` derniers messages (ancienneté croissante) pour restituer
   * le contexte du dialogue au LLM / à l'heuristique locale.
   */
  async recent(
    tenantId: string,
    from: string,
    limit = 10,
  ): Promise<{ role: 'user' | 'assistant'; content: string }[]> {
    const rows = await this.repo.find({
      where: { tenantId, from },
      order: { createdAt: 'DESC' },
      take: limit,
    });
    return rows
      .reverse()
      .map((r) => ({ role: r.role, content: r.content }));
  }
}
