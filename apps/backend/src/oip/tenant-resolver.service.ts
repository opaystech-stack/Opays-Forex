import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from '../auth/user.entity';
import { TenantEntity } from '../auth/tenant.entity';

/**
 * Service de résolution sécurisée du tenantId depuis un numéro WhatsApp.
 *
 * RÈGLE DE SÉCURITÉ (anti-usurpation) :
 *  - le tenantId NE provient JAMAIS du payload client ;
 *  - il est résolu côté serveur via l'index unique `users.phone` ;
 *  - le numéro est normalisé (E.164) avant requête.
 */
@Injectable()
export class TenantResolverService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
  ) {}

  /**
   * Résout le tenantId associé à un expéditeur WhatsApp.
   * Retourne `null` si introuvable (expéditeur inconnu → ignoré en amont).
   */
  async resolveTenantByPhone(fromNumber: string): Promise<string | null> {
    const normalized = this.normalizePhone(fromNumber);
    const user = await this.users.findOne({ where: { phone: normalized } });
    return user?.tenantId ?? null;
  }

  /** Vérifie qu'un tenant existe et est actif (cloisonnement niveau 1). */
  async isTenantActive(tenantId: string): Promise<boolean> {
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    return !!tenant && tenant.status === 'ACTIVE';
  }

  private normalizePhone(raw: string): string {
    return raw.replace(/[\s+]/g, '').replace(/^00/, '');
  }
}
