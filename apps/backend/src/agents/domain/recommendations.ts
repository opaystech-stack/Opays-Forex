/** Logique pure des agents IA (recommandations) — testable, sans dépendance framework. */

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReorderParams {
  dailyVelocity: number; // unités vendues par jour (moyenne)
  currentStock: number;
  leadTimeDays: number; // délai de réapprovisionnement
  safetyDays: number; // stock de sécurité (en jours de vente)
}

/**
 * Quantité conseillée à commander = demande pendant (délai + sécurité) − stock courant,
 * jamais négative, arrondie au supérieur.
 */
export function recommendReorderQty(params: ReorderParams): number {
  const { dailyVelocity, currentStock, leadTimeDays, safetyDays } = params;
  if (dailyVelocity <= 0) return 0;
  const demand = dailyVelocity * (leadTimeDays + safetyDays);
  return Math.max(0, Math.ceil(demand - currentStock));
}

export interface CustomerActivity {
  id: string;
  name: string;
  lastPurchaseAt: Date | null;
}

/** Clients sans achat depuis `inactivityDays` (ou jamais). */
export function findInactiveCustomers(
  customers: CustomerActivity[],
  now: Date,
  inactivityDays: number,
): CustomerActivity[] {
  const cutoff = now.getTime() - inactivityDays * DAY_MS;
  return customers.filter(
    (c) => c.lastPurchaseAt === null || c.lastPurchaseAt.getTime() < cutoff,
  );
}
