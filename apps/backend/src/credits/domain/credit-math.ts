/** Logique pure de calcul des crédits clients (solde, statut, échéance). */
export type CreditStatus = 'OPEN' | 'PARTIAL' | 'PAID';

export function creditStatus(principalMinor: number, paidMinor: number): CreditStatus {
  if (paidMinor <= 0) return 'OPEN';
  if (paidMinor >= principalMinor) return 'PAID';
  return 'PARTIAL';
}

export function balanceMinor(principalMinor: number, paidMinor: number): number {
  return principalMinor - paidMinor;
}

export interface PaymentOutcome {
  paidMinor: number;
  status: CreditStatus;
}

/**
 * Applique un paiement à un crédit.
 * - montant strictement positif ;
 * - le total payé ne peut jamais dépasser le principal (sur-paiement refusé).
 */
export function applyPayment(
  principalMinor: number,
  paidMinor: number,
  amountMinor: number,
): PaymentOutcome {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Le montant du paiement doit être un entier > 0');
  }
  const newPaid = paidMinor + amountMinor;
  if (newPaid > principalMinor) {
    throw new Error(
      `Sur-paiement refusé : ${newPaid} dépasse le principal ${principalMinor}`,
    );
  }
  return { paidMinor: newPaid, status: creditStatus(principalMinor, newPaid) };
}

/** En retard si non soldé ET échéance dépassée. */
export function isOverdue(status: CreditStatus, dueDate: Date, now: Date): boolean {
  return status !== 'PAID' && dueDate.getTime() < now.getTime();
}
