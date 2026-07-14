// Garde RBAC (couche Data) — applique le moteur de domaine pur et journalise les refus.
//
// Feature: mobile-expo-rewrite — Phase C (socle offline-first), tâche 10.1.
// Requirements:
//   - 8.2 : autoriser une fonction si et seulement si un rôle du magasin actif l'accorde,
//           refuser par défaut sinon.
//   - 8.3 : recalculer les permissions à partir du rôle correspondant au magasin actif lors d'un
//           changement de magasin.
//   - 8.4 : sur refus, n'exécuter aucune action, conserver l'état, et enregistrer une entrée
//           d'audit (utilisateur, fonction, magasin, horodatage) — outcome `denied_rbac`.
//   - 8.5 : appliquer le RBAC hors ligne à partir des rôles persistés localement.
//
// Cette garde ne contient AUCUNE règle de permission : elle délègue toute la décision au moteur
// de domaine PUR (`domain/rbac.ts`). Sa seule responsabilité supplémentaire est l'effet de bord
// d'audit sur refus, via l'`AuditLogWriter` existant (journal append-only immuable). Le moteur
// restant pur, l'évaluation fonctionne à l'identique hors ligne (Req. 8.5).

import {
  type AppFunction,
  isAuthorized,
  type Role,
  rolesForActiveStore,
} from '../domain/rbac';
import type { AuditLogWriter, TenantContext } from './repository';

/** Utilisateur d'audit par défaut lorsqu'aucune session n'est résolue. */
const UNKNOWN_USER = 'inconnu';

/** Options de construction de la garde RBAC. */
export interface RbacGuardOptions {
  /** Écrivain d'audit (journal immuable) : journalise les refus `denied_rbac`. Obligatoire. */
  readonly audit: AuditLogWriter;
  /** Résolveur de l'utilisateur courant pour l'entrée d'audit (défaut : « inconnu »). */
  readonly getCurrentUserId?: () => string;
  /** Horloge injectable (tests déterministes). */
  readonly now?: () => number;
}

/** Levée lorsqu'une fonction est refusée à l'utilisateur pour le magasin actif (Req. 8.4). */
export class RbacDeniedError extends Error {
  constructor(
    readonly fn: AppFunction,
    readonly context: TenantContext,
  ) {
    super(
      `Accès refusé : la fonction « ${fn} » n'est pas autorisée pour ce rôle sur le magasin actif.`,
    );
    this.name = 'RbacDeniedError';
  }
}

/**
 * Garde RBAC offline-first.
 *
 * Décide via le moteur de domaine pur si une fonction est autorisée pour les rôles du **magasin
 * actif**, et journalise une entrée d'audit `denied_rbac` à chaque refus. Aucune action métier
 * n'est exécutée par la garde elle-même : l'appelant n'exécute la fonction que si la garde
 * autorise (`isAllowed`) ou ne lève pas (`authorize`).
 */
export class RbacGuard {
  private readonly audit: AuditLogWriter;
  private readonly getCurrentUserId: () => string;
  private readonly now: () => number;

  constructor(options: RbacGuardOptions) {
    this.audit = options.audit;
    this.getCurrentUserId = options.getCurrentUserId ?? (() => UNKNOWN_USER);
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Évalue l'autorisation pour les rôles du magasin actif et journalise un audit sur refus.
   *
   * @returns `true` si au moins un rôle accorde `fn`, `false` sinon (refus par défaut). En cas de
   * refus, une entrée d'audit `denied_rbac` (utilisateur, fonction, magasin, horodatage) est
   * enregistrée avant le retour.
   */
  async isAllowed(
    ctx: TenantContext,
    roles: readonly Role[],
    fn: AppFunction,
  ): Promise<boolean> {
    const allowed = isAuthorized(roles, fn);
    if (!allowed) {
      await this.recordDenied(ctx, fn);
    }
    return allowed;
  }

  /**
   * Variante prenant les rôles **par magasin** et recalculant les rôles applicables au magasin
   * actif (Req. 8.3). Pratique au changement de magasin : il suffit de passer le nouveau
   * `ctx.storeId` et la table `rolesByStore` inchangée.
   */
  async isAllowedForActiveStore(
    ctx: TenantContext,
    rolesByStore: Readonly<Record<string, Role>>,
    fn: AppFunction,
  ): Promise<boolean> {
    return this.isAllowed(ctx, rolesForActiveStore(rolesByStore, ctx.storeId), fn);
  }

  /**
   * Comme {@link isAllowed} mais **lève** {@link RbacDeniedError} sur refus (après audit), pour
   * les points d'appel qui préfèrent une garde stricte. Ne renvoie rien si autorisé.
   */
  async authorize(
    ctx: TenantContext,
    roles: readonly Role[],
    fn: AppFunction,
  ): Promise<void> {
    if (!(await this.isAllowed(ctx, roles, fn))) {
      throw new RbacDeniedError(fn, ctx);
    }
  }

  /** Journalise une tentative refusée (entrée d'audit dédiée, immuable). */
  private async recordDenied(ctx: TenantContext, fn: AppFunction): Promise<void> {
    await this.audit.record({
      tenantId: ctx.tenantId,
      storeId: ctx.storeId, // MAGASIN (contexte actif)
      userId: this.getCurrentUserId(), // QUI
      fn, // QUOI
      at: this.now(), // HORODATAGE
      outcome: 'denied_rbac',
    });
  }
}
