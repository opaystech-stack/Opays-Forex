import { Currency, Money } from '../../common/domain/money';

/** Entrée d'une ligne de vente (montants en plus petite unité). */
export interface SaleLineInput {
  productId: string;
  quantity: number;
  unitPriceMinor: number;
  lineDiscountMinor?: number;
}

export interface SaleLineComputed {
  productId: string;
  quantity: number;
  unitPriceMinor: number;
  lineDiscountMinor: number;
  lineTotalMinor: number;
}

export interface SaleComputed {
  currency: Currency;
  lines: SaleLineComputed[];
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
}

export interface ComputeSaleParams {
  currency: Currency;
  lines: SaleLineInput[];
  discountMinor?: number;
}

/**
 * Calcule les totaux d'une vente (logique pure, sans dépendance framework/DB).
 *
 * Règles :
 *  - quantité strictement positive, prix et remises entiers ≥ 0 ;
 *  - total ligne = quantité × prix unitaire − remise ligne, jamais négatif ;
 *  - total vente = Σ totaux lignes − remise globale, jamais négatif ;
 *  - devise unique partagée par toutes les lignes.
 */
export function computeSale(params: ComputeSaleParams): SaleComputed {
  const { currency } = params;
  const globalDiscount = params.discountMinor ?? 0;

  if (!params.lines || params.lines.length === 0) {
    throw new Error('Une vente doit contenir au moins une ligne');
  }
  if (!Number.isInteger(globalDiscount) || globalDiscount < 0) {
    throw new Error('La remise globale doit être un entier ≥ 0');
  }

  let subtotal = Money.zero(currency);

  const lines: SaleLineComputed[] = params.lines.map((line) => {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error('La quantité d\'une ligne doit être un entier > 0');
    }
    if (!Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor < 0) {
      throw new Error('Le prix unitaire doit être un entier ≥ 0');
    }
    const lineDiscount = line.lineDiscountMinor ?? 0;
    if (!Number.isInteger(lineDiscount) || lineDiscount < 0) {
      throw new Error('La remise de ligne doit être un entier ≥ 0');
    }

    const gross = Money.of(line.unitPriceMinor, currency).multiply(line.quantity);
    const lineTotal = gross.subtract(Money.of(lineDiscount, currency)).clampZero();
    subtotal = subtotal.add(lineTotal);

    return {
      productId: line.productId,
      quantity: line.quantity,
      unitPriceMinor: line.unitPriceMinor,
      lineDiscountMinor: lineDiscount,
      lineTotalMinor: lineTotal.amountMinor,
    };
  });

  const total = subtotal.subtract(Money.of(globalDiscount, currency)).clampZero();

  return {
    currency,
    lines,
    subtotalMinor: subtotal.amountMinor,
    discountMinor: globalDiscount,
    totalMinor: total.amountMinor,
  };
}
