/** Construction des messages WhatsApp (logique pure, testable). */

export function formatMoney(amountMinor: number, currency: string): string {
  return `${(amountMinor / 100).toFixed(2)} ${currency}`;
}

export type CreditTone = 'poli' | 'ferme';

export function creditTone(daysOverdue: number): CreditTone {
  return daysOverdue > 7 ? 'ferme' : 'poli';
}

export function saleNotification(params: {
  totalMinor: number;
  currency: string;
  customerName?: string | null;
  remainingQty?: number | null;
}): string {
  const who = params.customerName ? ` à ${params.customerName}` : '';
  const stock =
    params.remainingQty != null ? ` Stock restant : ${params.remainingQty}.` : '';
  return `Vous avez vendu pour ${formatMoney(params.totalMinor, params.currency)}${who}.${stock}`;
}

export function lowStockAlert(params: {
  productName: string;
  remaining: number;
  threshold: number;
}): string {
  return `Alerte : ${params.productName} bientôt épuisé (${params.remaining} restant). Seuil : ${params.threshold}.`;
}

export function paymentReceived(params: {
  amountMinor: number;
  currency: string;
  customerName: string;
  balanceMinor: number;
}): string {
  return `Paiement de ${formatMoney(params.amountMinor, params.currency)} reçu de ${params.customerName}. Solde restant : ${formatMoney(params.balanceMinor, params.currency)}.`;
}

export function creditReminder(params: {
  customerName: string;
  amountMinor: number;
  currency: string;
  daysOverdue: number;
}): string {
  const amount = formatMoney(params.amountMinor, params.currency);
  if (creditTone(params.daysOverdue) === 'ferme') {
    return `Bonjour ${params.customerName}, votre paiement de ${amount} est en retard de ${params.daysOverdue} jours. Merci de régulariser au plus vite.`;
  }
  return `Bonjour ${params.customerName}, petit rappel : votre paiement de ${amount} est arrivé à échéance. Merci de votre confiance.`;
}

export function dailySummary(params: {
  date: string;
  currency: string;
  perStore: Array<{ name: string; totalMinor: number }>;
  topProduct?: string | null;
}): string {
  const lines = params.perStore
    .map((s) => `- ${s.name} : ${formatMoney(s.totalMinor, params.currency)}`)
    .join('\n');
  const total = params.perStore.reduce((sum, s) => sum + s.totalMinor, 0);
  const top = params.topProduct ? `\nProduit le plus vendu : ${params.topProduct}.` : '';
  return `Résumé du ${params.date} — Total : ${formatMoney(total, params.currency)}\n${lines}${top}`;
}
