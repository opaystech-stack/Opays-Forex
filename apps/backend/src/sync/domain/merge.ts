/**
 * Fusion d'enregistrements pour la synchronisation offline-first (logique pure).
 *
 * Sémantique : last-write-wins au niveau enregistrement (l'enregistrement au `updatedAt` le
 * plus récent l'emporte), avec détection des champs divergents pour remontée de conflit.
 * En cas d'égalité de timestamp, l'entrant (incoming) l'emporte (le client est la source de
 * vérité offline).
 */
export interface MergeOutcome<T> {
  merged: T;
  winner: 'server' | 'incoming';
  conflictedFields: string[];
}

export function mergeRecords<T extends Record<string, any>>(
  server: T,
  incoming: Partial<T>,
  fields: (keyof T)[],
  serverUpdatedAt: Date,
  incomingUpdatedAt: Date,
): MergeOutcome<T> {
  const incomingWins = incomingUpdatedAt.getTime() >= serverUpdatedAt.getTime();
  const winner: 'server' | 'incoming' = incomingWins ? 'incoming' : 'server';

  const conflictedFields: string[] = [];
  const merged: T = { ...server };

  for (const field of fields) {
    const hasIncoming = Object.prototype.hasOwnProperty.call(incoming, field);
    const serverValue = server[field];
    const incomingValue = hasIncoming ? (incoming[field] as T[keyof T]) : undefined;

    if (hasIncoming && incomingValue !== serverValue) {
      // Divergence réelle sur ce champ → conflit (la valeur perdante est écrasée).
      conflictedFields.push(field as string);
    }

    if (incomingWins && hasIncoming) {
      merged[field] = incomingValue as T[keyof T];
    }
    // si server gagne, on conserve la valeur serveur (déjà dans merged).
  }

  return { merged, winner, conflictedFields };
}
