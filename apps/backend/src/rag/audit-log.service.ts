import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  AuditAction,
  AuditLogEntity,
  AuditScopeSnapshot,
} from './entities/audit-log.entity';

/**
 * Entrée à consigner dans le Journal_Audit.
 *
 * NOTE SÉCURITÉ : `scope` ne doit transporter QUE des identifiants de cloisonnement
 * (tenant, boutique, rôle, portée). Aucun token ni secret ne doit y figurer. Le service
 * re-sérialise systématiquement le scope via une liste blanche de champs (voir
 * {@link AuditLogService.sanitizeScope}) afin de garantir cette invariant même si l'appelant
 * fournit, par erreur, des champs supplémentaires.
 */
export interface AuditEntryInput {
  /** Tenant concerné (== Boss_ID). */
  tenantId: string;
  /** Auteur de l'action (identifiant utilisateur). */
  actorId: string;
  /** Type d'action sensible. */
  action: AuditAction;
  /** Périmètre de cloisonnement (sans secret). Optionnel. */
  scope?: AuditScopeSnapshot | null;
  /** Cible optionnelle (documentId, draftId, token masqué, etc.). */
  targetId?: string | null;
}

/**
 * Champs de cloisonnement autorisés dans l'instantané sérialisé. Toute clé absente de cette
 * liste blanche est ignorée — garantie « zéro fuite de secret/token » (steering sécurité, R15.4).
 */
const ALLOWED_SCOPE_KEYS = [
  'tenantId',
  'role',
  'activeStoreId',
  'allowedStoreIds',
  'consolidated',
] as const;

/**
 * `AuditLogService` — écriture du Journal_Audit immuable « qui, quoi, quand ».
 *
 * APPEND-ONLY par conception : le service n'expose QUE {@link AuditLogService.append}. Aucune
 * méthode de mise à jour ni de suppression n'existe (R15.4, R18.5). L'horodatage est assigné
 * par le serveur au moment de l'écriture, jamais fourni par l'appelant. Le périmètre de
 * cloisonnement est re-sérialisé via une liste blanche stricte de sorte qu'aucun token ni
 * secret ne puisse être consigné, même par accident.
 */
@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly repo: Repository<AuditLogEntity>,
  ) {}

  /**
   * Consigne une action sensible dans le Journal_Audit. Append-only : une et une seule entrée
   * est insérée par appel, jamais modifiée ensuite.
   *
   * @returns l'entrée persistée (avec `id` et `at` assignés par le serveur).
   */
  async append(entry: AuditEntryInput): Promise<AuditLogEntity> {
    const record = this.repo.create({
      id: randomUUID(),
      tenantId: entry.tenantId,
      actorId: entry.actorId,
      action: entry.action,
      scope: this.sanitizeScope(entry.scope),
      targetId: entry.targetId ?? null,
      // Horodatage serveur : jamais issu de l'appelant (R18.5).
      at: new Date(),
    });
    return this.repo.save(record);
  }

  /**
   * Re-sérialise le périmètre de cloisonnement en ne conservant QUE les champs de la liste
   * blanche. Toute autre propriété (token, secret, donnée arbitraire) est écartée.
   *
   * Sérialisation typée et robuste : copies défensives des valeurs, normalisation des types
   * (chaînes pour les identifiants, booléen pour `consolidated`, tableau de chaînes pour
   * `allowedStoreIds`).
   */
  private sanitizeScope(
    scope: AuditScopeSnapshot | null | undefined,
  ): AuditScopeSnapshot | null {
    if (scope === null || scope === undefined || typeof scope !== 'object') {
      return null;
    }

    const source = scope as unknown as Record<string, unknown>;
    const safe: AuditScopeSnapshot = { tenantId: String(source.tenantId ?? '') };

    for (const key of ALLOWED_SCOPE_KEYS) {
      const value = source[key];
      if (value === undefined || value === null) {
        continue;
      }
      switch (key) {
        case 'tenantId':
        case 'role':
        case 'activeStoreId':
          safe[key] = String(value);
          break;
        case 'consolidated':
          safe.consolidated = Boolean(value);
          break;
        case 'allowedStoreIds':
          if (Array.isArray(value)) {
            safe.allowedStoreIds = value.map((v) => String(v));
          }
          break;
      }
    }

    return safe;
  }
}
