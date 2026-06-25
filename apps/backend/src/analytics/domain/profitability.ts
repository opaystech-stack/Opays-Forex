/**
 * Rentabilité — logique pure (testable, sans dépendance framework), design §B2.
 *
 * Règle d'or monétaire (R5.2, R9.2) : tout montant est un entier d'unités mineures
 * (`amountMinor`). Les sommes et la marge nette sont calculées en **arithmétique entière**, par
 * **devise**, JAMAIS en flottant — conformité OHADA. Aucune conversion inter-devises n'est
 * effectuée : chaque devise est agrégée séparément.
 */

/** Montant monétaire entier associé à une devise (jamais de flottant). */
export interface MoneyAmount {
  amountMinor: number;
  currency: string;
}

/** Ligne agrégeable : un montant entier d'unités mineures et sa devise. */
export interface AmountRow {
  currency: string;
  amountMinor: number;
}

/**
 * Somme les montants entiers par devise. Ignore les lignes dont le montant n'est pas un entier
 * fini (défense en profondeur : aucune valeur flottante ne contamine l'agrégat).
 */
export function sumByCurrency(rows: readonly AmountRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!Number.isInteger(row.amountMinor)) {
      continue;
    }
    const current = totals.get(row.currency) ?? 0;
    totals.set(row.currency, current + row.amountMinor);
  }
  return totals;
}

/**
 * Marge nette = Σ Ventes − Σ Dépenses, par devise, en entiers (R5.1, R5.2, R9.2).
 *
 * Produit exactement une entrée `MoneyAmount` par devise présente dans les Ventes OU les Dépenses.
 * Les devises sont triées par ordre alphabétique pour un résultat déterministe. La soustraction
 * reste entière (peut être négative si les Dépenses excèdent les Ventes).
 */
export function computeNetMargin(
  sales: readonly AmountRow[],
  expenses: readonly AmountRow[],
): MoneyAmount[] {
  const salesByCurrency = sumByCurrency(sales);
  const expensesByCurrency = sumByCurrency(expenses);

  const currencies = new Set<string>([
    ...salesByCurrency.keys(),
    ...expensesByCurrency.keys(),
  ]);

  return [...currencies]
    .sort()
    .map((currency) => ({
      currency,
      amountMinor:
        (salesByCurrency.get(currency) ?? 0) -
        (expensesByCurrency.get(currency) ?? 0),
    }));
}
