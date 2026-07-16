/**
 * Interface SDK OIP — Data Provider (Clean Architecture, Database Agnostic).
 *
 * Le moteur OIP (Sandbox de compétences marchandes) ne dépend JAMAIS du schéma
 * concret d'Opays Biz. Il consomme uniquement cette interface. C'est l'application
 * hôte (Biz) qui fournit l'accès à ses tables via `BizDataProvider` (adaptateur).
 *
 * Contrat de sécurité : TOUTE opération porte un `tenantId` résolu côté serveur
 * (jamais fourni par le client). Le provider DOIT rejeter tout `tenantId`
 * divergent du contexte d'exécution sandboxed (usurpation).
 */

/** Résultat du déconditionnement automatique Gros → Détail. */
export interface BulkBreakResult {
  /** Nombre d'unités de gros consommées (ex: cartons ouverts). */
  wholesaleUnitsConsumed: number;
  /** Nombre d'unités de détail ajoutées au stock (ex: bouteilles). */
  retailUnitsAdded: number;
}

/** Contexte d'exécution sandboxed — tenantId SERVEUR, jamais client. */
export interface OipExecutionContext {
  /** tenantId résolu de manière sécurisée (WhatsApp/fromNumber ou JWT). */
  tenantId: string;
  /** sessionId stable (conversation WhatsApp ou chat web). */
  sessionId: string;
  /** Rôle éventuel déjà validé en amont par OIP. */
  actorRole?: string;
}

export interface OipDataProvider {
  /** Résout le tenantId associé à un numéro WhatsApp (identification marchand). */
  resolveTenantByPhone(fromNumber: string): Promise<string | null>;

  // ---- Lecture (toutes filtrées par tenantId du contexte) ----

  /** Liste les clients du tenant. */
  listCustomers(ctx: OipExecutionContext): Promise<unknown[]>;
  /** Liste les produits du tenant. */
  listProducts(ctx: OipExecutionContext): Promise<unknown[]>;
  /** Résumé de stock CMUP/FIFO pour un produit. */
  getStock(ctx: OipExecutionContext, productId: string): Promise<unknown>;

  // ---- Écriture (toutes cloisonnées par tenantId) ----

  /** Crée une vente (déclenche autoBulkBreak pour les produits MIXTE/DETAIL). */
  creerVente(ctx: OipExecutionContext, payload: Record<string, unknown>): Promise<unknown>;
  /** Crée une facture à partir d'une vente. */
  creerFacture(ctx: OipExecutionContext, payload: Record<string, unknown>): Promise<unknown>;
  /** Enregistre un mouvement de stock (entrée/sortie/ajustement). */
  enregistrerMouvement(ctx: OipExecutionContext, payload: Record<string, unknown>): Promise<unknown>;
  /** Déconditionne automatiquement du gros vers le détail. */
  autoBulkBreak(
    ctx: OipExecutionContext,
    productId: string,
    requestedRetailQty: number,
  ): Promise<BulkBreakResult>;
}
