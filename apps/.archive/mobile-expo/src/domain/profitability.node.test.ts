/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 58 : Marge nette par devise (OHADA) (tâche 25.2).
 *
 * Feature: mobile-expo-rewrite, Property 58: Marge nette par devise (OHADA) : pour tout ensemble
 * de ventes et de dépenses, `netMarginByCurrency` calcule, pour chaque devise présente, la
 * différence entre la somme des ventes et la somme des dépenses de cette même devise, sans jamais
 * additionner des montants de devises différentes, et indexe chaque résultat par son code ISO 4217.
 *
 * **Validates: Requirements 22.1, 22.2, 22.4**
 *
 * Logique pure du domaine (`netMarginByCurrency`, src/domain/profitability.ts) — aucune I/O. Le
 * test tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { netMarginByCurrency } from './profitability';
import { isValidIso4217, type Money } from './money';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Devises ISO 4217 connues utilisées par les générateurs. Plusieurs devises distinctes sont
 * nécessaires pour exercer le cloisonnement inter-devises (aucune addition entre devises).
 */
const CURRENCIES = ['CDF', 'USD', 'EUR', 'XAF', 'ZAR'] as const;

/**
 * Génère un montant `Money` arbitraire en unités mineures entières (Req. 22.4). On autorise des
 * montants ≥ 0 pour couvrir largement l'espace d'entrée du calcul (la borne de saisie
 * `isValidAmount` relève d'une autre couche).
 */
const moneyArb: fc.Arbitrary<Money> = fc.record({
  amountMinor: fc.integer({ min: 0, max: 999_999_999_999 }),
  currency: fc.constantFrom(...CURRENCIES),
});

/** Calcule la somme attendue (par devise) des unités mineures d'une liste de montants. */
function expectedSumByCurrency(amounts: readonly Money[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const m of amounts) {
    totals.set(m.currency, (totals.get(m.currency) ?? 0) + m.amountMinor);
  }
  return totals;
}

describe('Property 58 — Marge nette par devise (OHADA) (Req. 22.1, 22.2, 22.4)', () => {
  // Feature: mobile-expo-rewrite, Property 58: Marge nette par devise (OHADA)
  it('calcule par devise Ventes − Dépenses, sans addition inter-devises, indexée par code ISO 4217', () => {
    fc.assert(
      fc.property(
        fc.array(moneyArb, { maxLength: 30 }),
        fc.array(moneyArb, { maxLength: 30 }),
        (sales, expenses) => {
          const margins = netMarginByCurrency(sales, expenses);

          const salesByCurrency = expectedSumByCurrency(sales);
          const expensesByCurrency = expectedSumByCurrency(expenses);
          const presentCurrencies = new Set<string>([
            ...salesByCurrency.keys(),
            ...expensesByCurrency.keys(),
          ]);

          // Couverture exacte : exactement les devises présentes dans les données, ni plus ni moins
          // (Req. 22.2 — un résultat séparé pour chaque devise présente).
          expect(margins.size).toBe(presentCurrencies.size);

          for (const [currency, money] of margins) {
            // (Req. 22.2) Chaque résultat est indexé par un code devise ISO 4217 valide…
            expect(isValidIso4217(currency)).toBe(true);
            // …et la clé d'indexation correspond bien au code devise du montant.
            expect(money.currency).toBe(currency);

            // (Req. 22.4) Calcul en unités mineures entières, jamais en flottant.
            expect(Number.isInteger(money.amountMinor)).toBe(true);

            // (Req. 22.1) Marge_Nette = somme des Ventes − somme des Dépenses de CETTE MÊME devise.
            const expectedMargin =
              (salesByCurrency.get(currency) ?? 0) -
              (expensesByCurrency.get(currency) ?? 0);
            expect(money.amountMinor).toBe(expectedMargin);
          }

          // (Req. 22.4) Cloisonnement strict : aucune devise présente n'est omise, donc aucun
          // montant n'a pu être « absorbé » dans le total d'une autre devise.
          for (const currency of presentCurrencies) {
            expect(margins.has(currency)).toBe(true);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
