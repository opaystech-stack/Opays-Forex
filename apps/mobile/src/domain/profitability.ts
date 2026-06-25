/**
 * Rentabilité OHADA — Marge_Nette par devise et rapport de rentabilité (domaine pur, sans I/O).
 *
 * Conformité OHADA (Req. 22) : la rentabilité distingue **trésorerie** (entrées et sorties
 * d'argent réelles) et **profit** (Ventes, Dépenses, Marge_Nette). Tous les calculs sont réalisés
 * en **unités mineures entières** associées à un **code devise ISO 4217**, jamais en flottant, et
 * chaque calcul est **restreint à une seule devise** : aucun montant de devises différentes n'est
 * jamais additionné (réutilisation de la garde inter-devises de {@link addMoney}).
 *
 * La Marge_Nette d'une devise = somme des Ventes − somme des Dépenses **de cette même devise**
 * (Req. 22.1). Le résultat est présenté séparément pour chaque devise présente, indexé par son
 * code ISO 4217 (Req. 22.2). Toute tentative de combiner des devises différentes est rejetée, les
 * données sources restant inchangées, avec un message d'erreur en français (Req. 22.5).
 *
 * Ce module est **pur** : il n'effectue aucune écriture ni I/O et est applicable hors ligne. La
 * mise en page de l'écran de rapport relève de la couche présentation, qui consomme les sections
 * libellées produites ici.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 22.1, 22.2, 22.3, 22.4, 22.5
 */

import { addMoney, isValidIso4217, type Money } from './money';

/**
 * Levée lorsqu'une opération de calcul de rentabilité tente de combiner des montants de devises
 * différentes (Req. 22.5). Les données sources restent inchangées ; le message en français
 * indique qu'une addition inter-devises n'est pas autorisée.
 */
export class MixedCurrencyProfitabilityError extends Error {
  constructor(
    readonly expected: string,
    readonly found: string,
  ) {
    super(
      `Addition inter-devises interdite dans le calcul de rentabilité : ${expected} ≠ ${found}`,
    );
    this.name = 'MixedCurrencyProfitabilityError';
  }
}

/**
 * Additionne des montants `Money` **par devise**, sans jamais additionner des montants de devises
 * différentes (Req. 22.4). Au sein d'une même devise, la somme s'appuie sur {@link addMoney} (garde
 * inter-devises réutilisée) et reste en unités mineures entières.
 *
 * @returns Une `Map` indexée par code devise ISO 4217 → somme des montants de cette devise.
 */
export function sumMoneyByCurrency(
  amounts: readonly Money[],
): Map<string, Money> {
  const totals = new Map<string, Money>();
  for (const amount of amounts) {
    const current = totals.get(amount.currency);
    // `addMoney` garantit que l'on n'additionne jamais deux devises différentes (Req. 22.5).
    totals.set(
      amount.currency,
      current === undefined ? amount : addMoney(current, amount),
    );
  }
  return totals;
}

/**
 * Calcule la **Marge_Nette par devise** = somme des Ventes − somme des Dépenses, pour chaque devise
 * présente dans les données, sans jamais additionner des montants de devises différentes (Req.
 * 22.1, 22.4). Chaque résultat est indexé par son code devise ISO 4217 (Req. 22.2).
 *
 * La marge d'une devise peut être nulle ou négative (Dépenses ≥ Ventes) : il s'agit d'un résultat
 * calculé, distinct des bornes de validation d'une **saisie** (`isValidAmount`). Le calcul demeure
 * en unités mineures entières.
 *
 * @param sales    Montants des Ventes (chacun en unités mineures + ISO 4217).
 * @param expenses Montants des Dépenses (chacun en unités mineures + ISO 4217).
 * @returns Une `Map` indexée par code devise ISO 4217 → Marge_Nette de cette devise.
 */
export function netMarginByCurrency(
  sales: readonly Money[],
  expenses: readonly Money[],
): Map<string, Money> {
  const salesByCurrency = sumMoneyByCurrency(sales);
  const expensesByCurrency = sumMoneyByCurrency(expenses);

  const margins = new Map<string, Money>();
  const currencies = new Set<string>([
    ...salesByCurrency.keys(),
    ...expensesByCurrency.keys(),
  ]);

  for (const currency of currencies) {
    const salesMinor = salesByCurrency.get(currency)?.amountMinor ?? 0;
    const expensesMinor = expensesByCurrency.get(currency)?.amountMinor ?? 0;
    margins.set(currency, {
      amountMinor: salesMinor - expensesMinor,
      currency,
    });
  }

  return margins;
}

// ---------------------------------------------------------------------------------------------
// Rapport de rentabilité — sections distinctes et libellées (Req. 22.2, 22.3)
// ---------------------------------------------------------------------------------------------

/** Libellé FR de la section des mouvements de trésorerie (Req. 22.3). */
export const CASH_SECTION_LABEL_FR = 'Mouvements de trésorerie';

/** Libellé FR de la section des éléments de profit (Req. 22.3). */
export const PROFIT_SECTION_LABEL_FR = 'Éléments de profit';

/** Libellés FR des postes de chaque section (Req. 22.3). */
export const PROFITABILITY_LABELS_FR = {
  cashIn: 'Entrées de trésorerie',
  cashOut: 'Sorties de trésorerie',
  cashBalance: 'Solde de trésorerie',
  sales: 'Ventes',
  expenses: 'Dépenses',
  netMargin: 'Marge nette',
} as const;

/**
 * Détail d'une devise dans la **section trésorerie** : entrées et sorties d'argent réelles, et leur
 * solde (entrées − sorties), tous en unités mineures entières et restreints à cette devise.
 */
export interface CashMovementByCurrency {
  readonly currency: string;
  readonly cashIn: Money;
  readonly cashOut: Money;
  readonly cashBalance: Money;
}

/**
 * Détail d'une devise dans la **section profit** : Ventes, Dépenses et Marge_Nette, tous en unités
 * mineures entières et restreints à cette devise (Req. 22.1, 22.3).
 */
export interface ProfitByCurrency {
  readonly currency: string;
  readonly sales: Money;
  readonly expenses: Money;
  readonly netMargin: Money;
}

/**
 * Rapport de rentabilité OHADA : deux sections **distinctes et explicitement libellées** (Req.
 * 22.3) — d'une part les mouvements de trésorerie, d'autre part les éléments de profit — chacune
 * présentée séparément par devise présente dans les données (Req. 22.2).
 */
export interface ProfitabilityReport {
  readonly cashSection: {
    readonly label: string;
    readonly byCurrency: readonly CashMovementByCurrency[];
  };
  readonly profitSection: {
    readonly label: string;
    readonly byCurrency: readonly ProfitByCurrency[];
  };
}

/**
 * Entrées du rapport de rentabilité. Les ventes et dépenses alimentent les éléments de profit
 * (Req. 22.1). Les mouvements de trésorerie réels (`cashIn`/`cashOut`) sont fournis séparément
 * lorsqu'ils diffèrent des ventes/dépenses (p. ex. ventes à crédit non encore encaissées) ; à
 * défaut, ils reprennent respectivement les ventes et les dépenses (cas comptant le plus courant).
 */
export interface ProfitabilityReportInput {
  readonly sales: readonly Money[];
  readonly expenses: readonly Money[];
  /** Encaissements réels. Défaut : les ventes (`sales`). */
  readonly cashIn?: readonly Money[];
  /** Décaissements réels. Défaut : les dépenses (`expenses`). */
  readonly cashOut?: readonly Money[];
}

/**
 * Construit le **rapport de rentabilité** OHADA (Req. 22.1, 22.2, 22.3).
 *
 * - Section **profit** : pour chaque devise présente, Ventes, Dépenses et Marge_Nette
 *   (= Ventes − Dépenses de la même devise), jamais d'addition inter-devises (Req. 22.1, 22.4).
 * - Section **trésorerie** : pour chaque devise présente, entrées, sorties et solde de trésorerie
 *   (= entrées − sorties de la même devise).
 *
 * Les deux sections sont libellées et renvoyées séparément (Req. 22.3). Au sein de chaque section,
 * les devises sont triées par ordre alphabétique de leur code ISO 4217 pour une présentation
 * stable. Tous les montants restent en unités mineures entières.
 *
 * @throws {MixedCurrencyProfitabilityError} si une somme combine implicitement deux devises (garde
 * défensive de {@link addMoney}). Les données sources ne sont jamais modifiées.
 */
export function profitabilityReport(
  input: ProfitabilityReportInput,
): ProfitabilityReport {
  const sales = input.sales;
  const expenses = input.expenses;
  const cashIn = input.cashIn ?? sales;
  const cashOut = input.cashOut ?? expenses;

  // Section profit : Ventes, Dépenses, Marge_Nette par devise.
  const salesByCurrency = sumMoneyByCurrency(sales);
  const expensesByCurrency = sumMoneyByCurrency(expenses);
  const profitCurrencies = sortedCurrencies(salesByCurrency, expensesByCurrency);

  const profitByCurrency: ProfitByCurrency[] = profitCurrencies.map((currency) => {
    const salesMinor = salesByCurrency.get(currency)?.amountMinor ?? 0;
    const expensesMinor = expensesByCurrency.get(currency)?.amountMinor ?? 0;
    return {
      currency,
      sales: { amountMinor: salesMinor, currency },
      expenses: { amountMinor: expensesMinor, currency },
      netMargin: { amountMinor: salesMinor - expensesMinor, currency },
    };
  });

  // Section trésorerie : entrées, sorties, solde par devise.
  const cashInByCurrency = sumMoneyByCurrency(cashIn);
  const cashOutByCurrency = sumMoneyByCurrency(cashOut);
  const cashCurrencies = sortedCurrencies(cashInByCurrency, cashOutByCurrency);

  const cashByCurrency: CashMovementByCurrency[] = cashCurrencies.map((currency) => {
    const inMinor = cashInByCurrency.get(currency)?.amountMinor ?? 0;
    const outMinor = cashOutByCurrency.get(currency)?.amountMinor ?? 0;
    return {
      currency,
      cashIn: { amountMinor: inMinor, currency },
      cashOut: { amountMinor: outMinor, currency },
      cashBalance: { amountMinor: inMinor - outMinor, currency },
    };
  });

  return {
    cashSection: { label: CASH_SECTION_LABEL_FR, byCurrency: cashByCurrency },
    profitSection: { label: PROFIT_SECTION_LABEL_FR, byCurrency: profitByCurrency },
  };
}

/**
 * Réunit les codes devises de deux agrégats et les renvoie triés alphabétiquement (présentation
 * stable, Req. 22.2). Vérifie que chaque code est un ISO 4217 connu.
 */
function sortedCurrencies(
  a: ReadonlyMap<string, Money>,
  b: ReadonlyMap<string, Money>,
): string[] {
  const currencies = new Set<string>([...a.keys(), ...b.keys()]);
  return [...currencies]
    .filter((currency) => isValidIso4217(currency))
    .sort((x, y) => x.localeCompare(y));
}
