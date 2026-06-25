/**
 * Test de propriété — validation montant + devise (domaine pur).
 *
 * Property 25 : Validation montant + devise (unités mineures, ISO 4217).
 * Pour tout montant et code devise saisis, l'opération est acceptée si et
 * seulement si le montant est un entier compris entre 1 et 999 999 999 999
 * (jamais un flottant) ET le code devise est un code ISO 4217 valide à 3
 * lettres ; sinon elle est rejetée.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 10.4, 10.5, 12.2, 12.3, 12.4, 21.4
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule
 * fonction de test par propriété de conception.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  isValidAmount,
  isValidIso4217,
  MIN_AMOUNT_MINOR,
  MAX_AMOUNT_MINOR,
} from './index';

/**
 * Oracle indépendant : codes ISO 4217 reconnus par l'application.
 *
 * Cette liste reflète l'ensemble connu côté domaine (money.ts). La dupliquer
 * ici en fait une spécification de référence indépendante : si la liste du
 * domaine diverge, le test l'attrape.
 */
const KNOWN_CODES: readonly string[] = [
  'CDF', 'USD', 'EUR',
  'XAF', 'XOF', 'ZAR', 'RWF', 'UGX', 'TZS', 'KES', 'ZMW', 'AOA', 'NGN',
  'GHS', 'ETB', 'BIF',
  'GBP', 'JPY', 'CNY', 'CHF', 'CAD', 'AUD', 'INR', 'AED',
];
const KNOWN_CODE_SET: ReadonlySet<string> = new Set(KNOWN_CODES);

// --- Générateurs montant ------------------------------------------------------

/** Montant entier strictement dans l'intervalle accepté → attendu : valide. */
const validAmount: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR })
  .map((value) => ({ value, valid: true }));

/** Entiers hors bornes (≤ 0 ou > max) → attendu : invalide. */
const outOfRangeAmount: fc.Arbitrary<{ value: number; valid: boolean }> =
  fc
    .oneof(
      fc.integer({ min: -1_000_000_000, max: 0 }), // zéro et négatifs
      fc.integer({
        min: MAX_AMOUNT_MINOR + 1,
        max: Number.MAX_SAFE_INTEGER,
      }), // au-delà du plafond
    )
    .map((value) => ({ value, valid: false }));

/** Flottants non entiers (même dans la plage) → attendu : invalide. */
const floatAmount: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .tuple(
    fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR - 1 }),
    fc.integer({ min: 1, max: 99 }),
  )
  .map(([whole, frac]) => ({ value: whole + frac / 100, valid: false }))
  .filter(({ value }) => !Number.isInteger(value));

/** Valeurs non finies → attendu : invalide. */
const nonFiniteAmount: fc.Arbitrary<{ value: number; valid: boolean }> =
  fc
    .constantFrom(NaN, Infinity, -Infinity)
    .map((value) => ({ value, valid: false }));

const amountArb = fc.oneof(
  validAmount,
  outOfRangeAmount,
  floatAmount,
  nonFiniteAmount,
);

// --- Générateurs devise -------------------------------------------------------

/** Code ISO 4217 connu → attendu : valide. */
const validCurrency: fc.Arbitrary<{ value: string; valid: boolean }> = fc
  .constantFrom(...KNOWN_CODES)
  .map((value) => ({ value, valid: true }));

/** 3 lettres majuscules mais code inconnu → attendu : invalide. */
const unknownUpperCurrency: fc.Arbitrary<{ value: string; valid: boolean }> =
  fc
    .stringMatching(/^[A-Z]{3}$/)
    .filter((value) => !KNOWN_CODE_SET.has(value))
    .map((value) => ({ value, valid: false }));

/** Mauvaise casse / longueur / caractères non alphabétiques → invalide. */
const malformedCurrency: fc.Arbitrary<{ value: string; valid: boolean }> = fc
  .oneof(
    // mauvaise casse (un code connu en minuscules reste rejeté)
    fc.constantFrom(...KNOWN_CODES).map((c) => c.toLowerCase()),
    // longueur incorrecte
    fc.stringMatching(/^[A-Z]{1,2}$/),
    fc.stringMatching(/^[A-Z]{4,6}$/),
    // contient chiffres / symboles
    fc.stringMatching(/^[A-Z]{2}[0-9]$/),
    fc.constantFrom('', '12', 'us$', 'Cdf', 'eUr'),
  )
  .map((value) => ({ value, valid: false }));

const currencyArb = fc.oneof(
  validCurrency,
  unknownUpperCurrency,
  malformedCurrency,
);

describe('Money — validation montant + devise', () => {
  // Feature: mobile-expo-rewrite, Property 25: Validation montant + devise (unités mineures, ISO 4217)
  it('accepte un (montant, devise) ssi montant entier dans [1, MAX] ET devise ISO 4217 connue', () => {
    fc.assert(
      fc.property(amountArb, currencyArb, (amount, currency) => {
        const amountOk = isValidAmount(amount.value);
        const currencyOk = isValidIso4217(currency.value);

        // Chaque validateur respecte sa spécification (oracle indépendant).
        expect(amountOk).toBe(amount.valid);
        expect(currencyOk).toBe(currency.valid);

        // L'opération est acceptée ssi les deux conditions sont vraies.
        const accepted = amountOk && currencyOk;
        expect(accepted).toBe(amount.valid && currency.valid);
      }),
      { numRuns: 200 },
    );
  });
});

/* ==========================================================================
 * Coquille_Maps — montants OHADA NON signés (Properties 10, 11, 12)
 *
 * Feature: mobile-maps-shell-ui
 * ========================================================================== */
import {
  isValidAmountMinor,
  formatAmountMinor,
  addMoney,
  subMoney,
  mulMoney,
  AMOUNT_MINOR_MIN,
  AMOUNT_MINOR_MAX,
  type Money,
} from './index';

/** Moitié de la borne haute : garantit qu'une addition reste dans la plage. */
const AMOUNT_HALF_MAX = Math.floor(AMOUNT_MINOR_MAX / 2);

/** Montant entier non signé valide (0..MAX) → attendu : valide. */
const validUnsignedAmount: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_MINOR_MAX })
  .map((value) => ({ value, valid: true }));

/** Entiers hors plage non signée (< 0 ou > MAX) → attendu : invalide. */
const outOfRangeUnsigned: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .oneof(
    fc.integer({ min: -1_000_000_000, max: -1 }), // strictement négatifs
    fc.integer({ min: AMOUNT_MINOR_MAX + 1, max: Number.MAX_SAFE_INTEGER }),
  )
  .map((value) => ({ value, valid: false }));

/** Flottants non entiers dans la plage → attendu : invalide. */
const floatUnsigned: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .tuple(
    fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_MINOR_MAX - 1 }),
    fc.integer({ min: 1, max: 99 }),
  )
  .map(([whole, frac]) => ({ value: whole + frac / 100, valid: false }))
  .filter(({ value }) => !Number.isInteger(value));

/** Valeurs non finies → attendu : invalide. */
const nonFiniteUnsigned: fc.Arbitrary<{ value: number; valid: boolean }> = fc
  .constantFrom(NaN, Infinity, -Infinity)
  .map((value) => ({ value, valid: false }));

const unsignedAmountArb = fc.oneof(
  validUnsignedAmount,
  outOfRangeUnsigned,
  floatUnsigned,
  nonFiniteUnsigned,
);

describe('Money OHADA (Coquille_Maps) — montants non signés', () => {
  // Feature: mobile-maps-shell-ui, Property 10: Validité des montants OHADA — isValidAmountMinor renvoie vrai ssi entier non signé dans 0..999 999 999 999 ; toute valeur fractionnaire, négative, non numérique ou hors plage est rejetée.
  it('Property 10 — accepte un montant ssi entier non signé dans [0, MAX]', () => {
    fc.assert(
      fc.property(unsignedAmountArb, (amount) => {
        expect(isValidAmountMinor(amount.value)).toBe(amount.valid);
      }),
      { numRuns: 300 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 11: Le formatage des montants préserve la valeur — pour tout montant entier non signé valide, formatAmountMinor produit une chaîne d'où la valeur entière source est récupérable à l'identique, sans flottant.
  it('Property 11 — formatAmountMinor préserve la valeur entière source', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_MINOR_MAX }),
        fc.constantFrom(...KNOWN_CODES),
        (amountMinor, currency) => {
          const formatted = formatAmountMinor(amountMinor, currency);
          // La valeur entière source est récupérable à l'identique en extrayant
          // les seuls chiffres de la chaîne d'affichage (sans recourir à un float).
          const digitsOnly = formatted.replace(/\D/g, '');
          expect(digitsOnly).toBe(amountMinor.toString());
          expect(Number(digitsOnly)).toBe(amountMinor);
          // Le code devise est présent ; aucune altération de la valeur.
          expect(formatted).toContain(currency);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: mobile-maps-shell-ui, Property 12: Arithmétique entière fermée des montants — pour tous montants valides de même devise et toute quantité entière ≥ 0, addition/soustraction/multiplication produisent un entier non signé (≥ 0, dans la plage) sans arrondi ; une soustraction passant sous zéro est signalée plutôt que stockée négative.
  it('Property 12 — arithmétique entière fermée et non signée des montants', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_HALF_MAX }),
        fc.integer({ min: AMOUNT_MINOR_MIN, max: AMOUNT_HALF_MAX }),
        fc.integer({ min: AMOUNT_MINOR_MIN, max: 999_999 }),
        fc.integer({ min: 0, max: 999_999 }),
        fc.constantFrom(...KNOWN_CODES),
        (rawA, rawB, mulBase, qty, currency) => {
          const hi = Math.max(rawA, rawB);
          const lo = Math.min(rawA, rawB);
          const moneyHi: Money = { amountMinor: hi, currency };
          const moneyLo: Money = { amountMinor: lo, currency };

          // Addition : entier non signé, dans la plage, sans arrondi.
          const sum = addMoney(moneyHi, moneyLo);
          expect(Number.isInteger(sum.amountMinor)).toBe(true);
          expect(sum.amountMinor).toBe(hi + lo);
          expect(sum.amountMinor).toBeGreaterThanOrEqual(0);
          expect(sum.amountMinor).toBeLessThanOrEqual(AMOUNT_MINOR_MAX);

          // Soustraction valide (hi ≥ lo) : résultat entier non signé exact.
          const diff = subMoney(moneyHi, moneyLo);
          expect(Number.isInteger(diff.amountMinor)).toBe(true);
          expect(diff.amountMinor).toBe(hi - lo);
          expect(diff.amountMinor).toBeGreaterThanOrEqual(0);

          // Soustraction passant sous zéro : signalée, jamais stockée négative.
          if (hi > lo) {
            expect(() => subMoney(moneyLo, moneyHi)).toThrow();
          } else {
            // hi === lo ⇒ résultat nul autorisé.
            expect(subMoney(moneyLo, moneyHi).amountMinor).toBe(0);
          }

          // Multiplication par une quantité entière ≥ 0 : entier non signé sans arrondi.
          const product = mulMoney({ amountMinor: mulBase, currency }, qty);
          expect(Number.isInteger(product.amountMinor)).toBe(true);
          expect(product.amountMinor).toBe(mulBase * qty);
          expect(product.amountMinor).toBeGreaterThanOrEqual(0);
          expect(product.amountMinor).toBeLessThanOrEqual(AMOUNT_MINOR_MAX);
        },
      ),
      { numRuns: 300 },
    );
  });
});
