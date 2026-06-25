/** Stratégie de résolution de conflit par type d'entité (cf. steering offline-first). */
export type ConflictStrategy = 'keep-both' | 'merge';

export type SyncEntity =
  | 'product'
  | 'customer'
  | 'sale'
  | 'stock_movement'
  | 'expense';

export const CONFLICT_POLICY: Record<SyncEntity, ConflictStrategy> = {
  // Ventes, mouvements et dépenses : on ne fusionne jamais, on conserve les enregistrements
  // distincts (idempotence par id). Une Depense est immuable une fois confirmée.
  sale: 'keep-both',
  stock_movement: 'keep-both',
  expense: 'keep-both',
  // Produits et clients : fusion champ-à-champ (last-write-wins + remontée de divergences).
  product: 'merge',
  customer: 'merge',
};

export function strategyFor(entity: SyncEntity): ConflictStrategy {
  return CONFLICT_POLICY[entity];
}
