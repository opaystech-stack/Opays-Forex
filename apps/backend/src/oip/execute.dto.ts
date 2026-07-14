import { IsObject, IsOptional, IsString } from 'class-validator';

/**
 * Corps de `POST /api/oip/execute` (ADR-012 §3 — Dispatcher sémantique).
 *
 * OIP envoie un triplet universel : entité + opération + payload.
 * `actorId` est le `tenantId` pour lequel OIP agit (le dispatcher OIP est un
 * acteur SYSTÈME, non un utilisateur JWT — voir cadrage §3.4). En mode local,
 * le tenant est fourni explicitement par OIP ; côté produit, on vérifie qu'il
 * correspond à un tenant réel et actif (cloisonnement niveau 1 préservé).
 */
export class ExecuteDto {
  @IsString()
  entity: string;

  @IsString()
  operation: string;

  /** Payload propre à l'opération (forwardé au service métier réel). */
  @IsObject()
  payload: Record<string, unknown>;

  /** tenantId pour lequel OIP agit. Requis pour le cloisonnement produit. */
  @IsOptional()
  @IsString()
  actorId?: string;

  /**
   * Rôle éventuel de l'acteur, déjà validé par OIP en amont (ADR-012 §3).
   * Si fourni, il est vérifié contre les `roles` déclarés du manifeste ;
   * s'il est absent, seule l'existence de l'opération est contrôlée (OIP reste
   * responsable de l'habilitation en amont).
   */
  @IsOptional()
  @IsString()
  actorRole?: string;
}
