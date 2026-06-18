/** Stratégie de résolution de conflit par type d'entité (cf. steering offline-first). */
export type ConflictStrategy = 'keep-both' | 'merge';

export type SyncEntity = 'product' | 'customer' | 'sale' | 'stock_movement';

export const CONFLICT_POLICY: Record<SyncEntity, ConflictStrategy> = {
  // Ventes et mouvements : on ne fusionne jamais, on conserve les enregistrements distincts
  // (idempotence par id). Le stock dérive de la somme des mouvements.
  sale: 'keep-both',
  stock_movement: 'keep-both',
  // Produits et clients : fusion champ-à-champ (last-write-wins + remontée de divergences).
  product: 'merge',
  customer: 'merge',
};

export function strategyFor(entity: SyncEntity): ConflictStrategy {
  return CONFLICT_POLICY[entity];
}
