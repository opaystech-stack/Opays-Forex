/**
 * Filet de sécurité PBT — Arithmétique monétaire non signée & formatage (domaine pur).
 *
 * Ce fichier pose un filet golden destiné à la Phase_Nettoyage : si un Lot
 * ultérieur (durcissement de typage, suppression de code mort, etc.) altère le
 * comportement OHADA des opérations monétaires, cette propriété échoue.
 *
 * Il COMPLÈTE — sans les remplacer — les tests d'invariants déjà présents
 * (`money.property.test.ts` Properties 10/11/12, `__tests__/add-money.property.test.ts`
 * Property 59). Il implémente UNIQUEMENT la propriété de conception ci-dessous.
 *
 * Domaine pur → exécuté par le projet Jest « node » (suffixe `*.node.test.ts`).
 *
 * Feature: mobile-code-cleanup, Property 2: Arithmétique monétaire non signée et formatage préservant l'entier
 * Validates: Requirements 2.6, 5.4
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  addMoney,
  subMoney,
  mulMoney,
  formatAmountMinor,
  AMOUNT_MINOR_MIN,
  AMOUNT_MINOR_MAX,
  type Money,
} from './money';

/** Nombre minimal d'itérations imposé par la stratégie de test (design.md). */
const NUM_RUNS = 100;

/**
 * Sous-ensemble de codes devises ISO 4217 reconnus, suffisant pour générer des
 * couples de devises identiques ou distinctes.
 */
const CURRENCIES = ['CDF', 'USD', 'EUR', 'XAF', 'ZAR', 'GBP'] as const;

/**
 * Moitié de la borne haute : garantit qu'une addition de deux montants tirés
 * dans cette plage reste dans l'intervalle non signé valide [0, MAX].
 */
const AMOUNT_HALF_MAX = Math.floor(AMOUNT_MINOR_MAX / 2);

/** Montant non signé borné pour additions sûres (∈ [0, MAX/2]). */
const arbHalfAmount = fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_HALF_MAX });

/** Montant non signé sur toute la plage valide (∈ [0, MAX]) pour le formatage. */
const arbFullAmount = fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_MINOR_MAX });

/** Base de multiplication bornée pour que le produit reste exact et borné. */
const arbMulBase = fc.integer({ min: AMOUNT_MINOR_MIN, max: 999_999 });

/** Quantité entière valide (≥ 0). */
const arbValidQty = fc.integer({ min: 0, max: 999 });

/** Quantité invalide : entier strictement négatif → doit être rejetée. */
const arbNegativeQty = fc.integer({ min: -1_000_000, max: -1 });

/** Code devise ISO 4217 reconnu. */
const arbCurrency = fc.constantFrom(...CURRENCIES);

describe('Money — Property 2 : arithmétique non signée et formatage préservant l’entier', () => {
  // Feature: mobile-code-cleanup, Property 2: Arithmétique monétaire non signée et formatage préservant l'entier
  it('addMoney/subMoney jamais négatifs (subMoney lève sous zéro), mulMoney rejette qty<0, inter-devises rejeté, formatAmountMinor préserve l’entier', () => {
    fc.assert(
      fc.property(
        arbHalfAmount,
        arbHalfAmount,
        arbCurrency,
        arbCurrency,
        arbMulBase,
        arbValidQty,
        arbNegativeQty,
        arbFullAmount,
        (rawA, rawB, currencyA, currencyB, mulBase, validQty, negativeQty, formatAmount) => {
          const hi = Math.max(rawA, rawB);
          const lo = Math.min(rawA, rawB);

          // --- Arithmétique mono-devise (currencyA) -------------------------
          const moneyHi: Money = { amountMinor: hi, currency: currencyA };
          const moneyLo: Money = { amountMinor: lo, currency: currencyA };

          // addMoney : entier non signé exact, jamais négatif, dans la plage.
          const sum = addMoney(moneyHi, moneyLo);
          expect(Number.isInteger(sum.amountMinor)).toBe(true);
          expect(sum.amountMinor).toBe(hi + lo);
          expect(sum.amountMinor).toBeGreaterThanOrEqual(0);
          expect(sum.amountMinor).toBeLessThanOrEqual(AMOUNT_MINOR_MAX);

          // subMoney (hi ≥ lo) : entier non signé exact, jamais négatif.
          const diff = subMoney(moneyHi, moneyLo);
          expect(Number.isInteger(diff.amountMinor)).toBe(true);
          expect(diff.amountMinor).toBe(hi - lo);
          expect(diff.amountMinor).toBeGreaterThanOrEqual(0);

          // subMoney passant sous zéro : levée plutôt que stockage négatif.
          if (hi > lo) {
            expect(() => subMoney(moneyLo, moneyHi)).toThrow();
          } else {
            // hi === lo ⇒ résultat nul autorisé (non signé, ≥ 0).
            expect(subMoney(moneyLo, moneyHi).amountMinor).toBe(0);
          }

          // --- mulMoney : qty ≥ 0 accepté, qty < 0 rejeté ------------------
          const product = mulMoney({ amountMinor: mulBase, currency: currencyA }, validQty);
          expect(Number.isInteger(product.amountMinor)).toBe(true);
          expect(product.amountMinor).toBe(mulBase * validQty);
          expect(product.amountMinor).toBeGreaterThanOrEqual(0);

          expect(() =>
            mulMoney({ amountMinor: mulBase, currency: currencyA }, negativeQty),
          ).toThrow();

          // --- Arithmétique inter-devises : rejetée (add ET sub) ------------
          if (currencyA !== currencyB) {
            const other: Money = { amountMinor: lo, currency: currencyB };
            expect(() => addMoney(moneyHi, other)).toThrow();
            expect(() => subMoney(moneyHi, other)).toThrow();
          }

          // --- formatAmountMinor préserve EXACTEMENT l'entier source --------
          // Les chiffres de la chaîne (séparateurs retirés) == décimale entière
          // source ; aucune conversion en flottant ni arrondi.
          const formatted = formatAmountMinor(formatAmount, currencyA);
          const digitsOnly = formatted.replace(/\D/g, '');
          expect(digitsOnly).toBe(formatAmount.toString());
          expect(Number(digitsOnly)).toBe(formatAmount);
          expect(formatted).toContain(currencyA);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
