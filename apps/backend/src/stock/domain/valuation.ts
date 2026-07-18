/**
 * Valorisation de stock — logique pure (FIFO et CMUP).
 *
 * À partir d'une liste CHRONOLOGIQUE de mouvements, calcule :
 *  - la quantité restante,
 *  - la valeur du stock restant (en plus petite unité),
 *  - le coût des marchandises sorties (COGS) cumulé,
 *  - le coût unitaire moyen restant.
 *
 * Conventions de mouvement :
 *  - IN          : entrée (quantity > 0, unitCostMinor requis) — alimente les lots.
 *  - OUT         : sortie (quantity > 0) — consomme le stock.
 *  - ADJUSTMENT  : correction ; quantity > 0 = entrée au coût courant, quantity < 0 = sortie.
 */
export type ValuationMethod = 'fifo' | 'cmup';

export type MovementType = 'IN' | 'OUT' | 'ADJUSTMENT';

export interface InventoryMovement {
  type: MovementType;
  quantity: number; // entier ; signé uniquement pour ADJUSTMENT
  unitCostMinor?: number; // requis pour IN
  storeId?: string | null; // boutique concernée (utile pour le regroupement géo)
}

export interface ValuationResult {
  remainingQty: number;
  remainingValueMinor: number;
  cogsMinor: number;
  avgUnitCostMinor: number;
}

function isInbound(m: InventoryMovement): boolean {
  return m.type === 'IN' || (m.type === 'ADJUSTMENT' && m.quantity > 0);
}

/** Quantité courante d'un produit (somme algébrique). */
export function currentQuantity(movements: InventoryMovement[]): number {
  return movements.reduce((qty, m) => {
    if (isInbound(m)) return qty + Math.abs(m.quantity);
    return qty - Math.abs(m.quantity);
  }, 0);
}

function valuateFifo(movements: InventoryMovement[]): ValuationResult {
  const lots: Array<{ qty: number; unitCost: number }> = [];
  let cogs = 0;

  for (const m of movements) {
    if (isInbound(m)) {
      lots.push({ qty: Math.abs(m.quantity), unitCost: m.unitCostMinor ?? 0 });
    } else {
      let toConsume = Math.abs(m.quantity);
      while (toConsume > 0) {
        const lot = lots[0];
        if (!lot) {
          throw new Error('Stock insuffisant pour la valorisation (FIFO)');
        }
        const take = Math.min(lot.qty, toConsume);
        cogs += take * lot.unitCost;
        lot.qty -= take;
        toConsume -= take;
        if (lot.qty === 0) lots.shift();
      }
    }
  }

  const remainingQty = lots.reduce((s, l) => s + l.qty, 0);
  const remainingValue = lots.reduce((s, l) => s + l.qty * l.unitCost, 0);
  const avg = remainingQty > 0 ? Math.round(remainingValue / remainingQty) : 0;
  return { remainingQty, remainingValueMinor: remainingValue, cogsMinor: cogs, avgUnitCostMinor: avg };
}

function valuateCmup(movements: InventoryMovement[]): ValuationResult {
  let qty = 0;
  let value = 0;
  let cogs = 0;

  for (const m of movements) {
    if (isInbound(m)) {
      const fallback = qty > 0 ? Math.round(value / qty) : 0;
      const unitCost = m.unitCostMinor ?? fallback;
      qty += Math.abs(m.quantity);
      value += Math.abs(m.quantity) * unitCost;
    } else {
      const consume = Math.abs(m.quantity);
      if (consume > qty) {
        throw new Error('Stock insuffisant pour la valorisation (CMUP)');
      }
      const avg = qty > 0 ? value / qty : 0;
      const cost = Math.round(consume * avg);
      cogs += cost;
      value -= cost;
      qty -= consume;
    }
  }

  const avg = qty > 0 ? Math.round(value / qty) : 0;
  return { remainingQty: qty, remainingValueMinor: value, cogsMinor: cogs, avgUnitCostMinor: avg };
}

export function valuate(
  movements: InventoryMovement[],
  method: ValuationMethod = 'cmup',
): ValuationResult {
  return method === 'fifo' ? valuateFifo(movements) : valuateCmup(movements);
}
