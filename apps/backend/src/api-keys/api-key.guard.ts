import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKeyEntity } from './api-key.entity';
import { hashApiKey } from './domain/api-key';

/** Garde d'accès machine : valide l'en-tête x-api-key et fixe le tenant de la requête. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(ApiKeyEntity)
    private readonly repo: Repository<ApiKeyEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const provided = req.headers['x-api-key'];
    if (!provided || typeof provided !== 'string') {
      throw new UnauthorizedException("Clé d'API manquante (en-tête x-api-key)");
    }
    const row = await this.repo.findOne({
      where: { keyHash: hashApiKey(provided), revoked: false },
    });
    if (!row) {
      throw new UnauthorizedException("Clé d'API invalide ou révoquée");
    }
    req.user = { sub: row.id, tenantId: row.tenantId, role: 'API_KEY' };
    void this.repo.update(row.id, { lastUsedAt: new Date() });
    return true;
  }
}
