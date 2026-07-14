/**
 * Categorie_Depense — ensemble fermé des catégories de Depense (R1.9).
 *
 * Les valeurs stockées sont stables (clés techniques) ; l'étiquette française n'est utilisée que
 * pour l'affichage. Les accents sont volontairement absents des clés techniques pour rester
 * portables (URL, persistance, comparaisons), conformément à la spec qui liste les catégories
 * { transport, loyer, électricité, salaires, achat marchandise, divers }.
 */
export const EXPENSE_CATEGORIES = [
  'transport',
  'loyer',
  'electricite',
  'salaires',
  'achat_marchandise',
  'divers',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Devises admises pour une Depense (sous-ensemble des Currency supportées, R1.2). */
export const EXPENSE_CURRENCIES = ['USD', 'CDF'] as const;

/** Vrai si la valeur fournie appartient à l'ensemble fermé des Categorie_Depense. */
export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return (
    typeof value === 'string' &&
    (EXPENSE_CATEGORIES as readonly string[]).includes(value)
  );
}
