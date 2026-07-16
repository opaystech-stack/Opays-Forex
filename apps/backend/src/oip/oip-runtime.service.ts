import { Injectable, Logger } from '@nestjs/common';
import { TenantResolverService } from './tenant-resolver.service';
import { BizDataProvider } from './sdk/biz-data-provider';
import { OipSandboxService } from './oip-sandbox.service';
import { skillsForSector, OipSkill } from './skills/catalog';
import type { OipExecutionContext } from './sdk/oip-data-provider';

/**
 * Orchestrateur runtime OIP (Phase 1).
 *
 * Flux d'un message WhatsApp entrant :
 *  1. `resolveTenantByPhone(from)` → tenantId SERVEUR (jamais du payload) ;
 *  2. chargement du profil sectoriel → catalogue de Skills ;
 *  3. sélection de la Skill (par l'hôte OIP / LLM) ;
 *  4. exécution sandboxée via `OipSandboxService` (isolated-vm) ;
 *  5. le SDK `BizDataProvider` applique chaque opération, strictement
 *     cloisonnée par `tenantId` du contexte.
 *
 * Le `tenantId` est injecté dans le contexte AVANT toute exécution et ne peut
 * pas être écrasé par le LLM (voir `BizDataProvider.stripForeignTenant`).
 */
@Injectable()
export class OipRuntimeService {
  private readonly logger = new Logger(OipRuntimeService.name);

  constructor(
    private readonly resolver: TenantResolverService,
    private readonly sandbox: OipSandboxService,
    private readonly biz: BizDataProvider,
  ) {}

  /**
   * Point d'entrée sécurisé pour un message WhatsApp.
   * @returns le résultat de la compétence exécutée, ou `null` si expéditeur inconnu.
   */
  async handleWhatsAppMessage(input: {
    from: string;
    skillId: string;
    skillCode: string;
    args: Record<string, unknown>;
    sessionId?: string;
  }): Promise<{ ok: boolean; result?: unknown; error?: string } | null> {
    // 1. Résolution SERVEUR du tenant (anti-usurpation).
    const tenantId = await this.resolver.resolveTenantByPhone(input.from);
    if (!tenantId) {
      this.logger.warn(`Expéditeur WhatsApp inconnu: ${input.from}`);
      return null; // ignoré en amont (cf. WhatsAppInboundService)
    }
    if (!(await this.resolver.isTenantActive(tenantId))) {
      return { ok: false, error: 'TENANT_SUSPENDED' };
    }

    // 2. Contexte d'exécution (tenantId garanti serveur).
    const ctx: OipExecutionContext = {
      tenantId,
      sessionId: input.sessionId ?? input.from,
    };

    // 3. Validation que la Skill appartient bien au catalogue du secteur.
    const allowed = await this.catalogForTenant(tenantId);
    if (!allowed.some((s) => s.id === input.skillId)) {
      return { ok: false, error: 'SKILL_NOT_ALLOWED_FOR_SECTOR' };
    }

    // 4. Exécution sandboxée.
    return this.sandbox.run(ctx, input.skillCode, this.biz, input.args);
  }

  /** Retourne le catalogue de Skills autorisé pour un tenant (via son secteur). */
  private async catalogForTenant(tenantId: string): Promise<OipSkill[]> {
    // Le secteur est porté par le tenant ; ici on interroge indirectement
    // via le resolver (le secteur n'est pas sur le tenant dans ce schéma, on
    // utilise donc le catalogue complet commun + sécurité par manifeste ailleurs).
    // Pour la Phase 1 on renvoie le catalogue commun (cloisonnement par tenantId).
    void tenantId;
    return skillsForSector('');
  }
}
