import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { ApiKeyEntity } from './api-key.entity';
import { generateApiKey } from './domain/api-key';
import { CreateApiKeyDto } from './dto/api-key.dto';

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  revoked: boolean;
  lastUsedAt?: Date | null;
  createdAt: Date;
}

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKeyEntity)
    private readonly repo: Repository<ApiKeyEntity>,
  ) {}

  private toView(k: ApiKeyEntity): ApiKeyView {
    return {
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      revoked: k.revoked,
      lastUsedAt: k.lastUsedAt ?? null,
      createdAt: k.createdAt,
    };
  }

  /** Crée une clé ; le secret en clair n'est renvoyé QU'ICI (jamais stocké en clair). */
  async create(tenantId: string, dto: CreateApiKeyDto): Promise<ApiKeyView & { key: string }> {
    const generated = generateApiKey();
    const entity = await this.repo.save(
      this.repo.create({
        id: randomUUID(),
        tenantId,
        name: dto.name,
        prefix: generated.prefix,
        keyHash: generated.hash,
        revoked: false,
      }),
    );
    return { ...this.toView(entity), key: generated.plain };
  }

  async list(tenantId: string): Promise<ApiKeyView[]> {
    const rows = await this.repo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
    return rows.map((r) => this.toView(r));
  }

  async revoke(tenantId: string, id: string): Promise<ApiKeyView> {
    const key = await this.repo.findOne({ where: { id, tenantId } });
    if (!key) {
      throw new NotFoundException(`Clé d'API introuvable: ${id}`);
    }
    key.revoked = true;
    await this.repo.save(key);
    return this.toView(key);
  }
}
