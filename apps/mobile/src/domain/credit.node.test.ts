/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 57 : Validation crédit / remboursement avec solde
 * (tâche 15.4).
 *
 * Feature: mobile-expo-rewrite, Property 57: Validation crédit / remboursement avec solde : pour
 * toute opération de crédit ou de remboursement, elle est acceptée si et seulement si le montant
 * est un entier valide en unités mineures (1..999 999 999 999), le code devise est ISO 4217 valide,
 * et (l'opération n'est pas un remboursement ou le montant ≤ solde dû) ; sinon ni le solde ni la
 * File_Sync ne sont modifiés et un message indique la cause du rejet.
 *
 * **Validates: Requirements 21.5**
 *
 * Logique pure du domaine (`validateCreditInput`, src/domain/credit.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  validateCreditInput,
  type CreditDraft,
  type CreditKind,
} from './credit';
import { MIN_AMOUNT_MINOR, MAX_AMOUNT_MINOR, isValidAmount, isValidIso4217 } from './money';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Quelques codes devises ISO 4217 valides (sous-ensemble reconnu par `money.ts`). */
const VALID_CURRENCIES = ['CDF', 'USD', 'EUR', 'XAF', 'ZAR', 'KES'] as const;

/** Codes devises invalides (longueur incorrecte, minuscules, inconnus de l'ensemble ISO 4217). */
const INVALID_CURRENCIES = ['', 'cd', 'cdf', 'US', 'EURO', 'XYZ', 'ZZZ', '123', 'C1F'] as const;

/**
 * Référence de vérité indépendante de l'implémentation : recalcule l'acceptation attendue
 * directement à partir des règles de la propriété (Req. 21.5), pour comparer à la sortie de
 * `validateCreditInput` sans dupliquer son code.
 */
function expectedAccept(draft: CreditDraft, balanceDue: number): boolean {
  const customerId = typeof draft.customerId === 'string' ? draft.customerId.trim() : '';
  if (customerId.length === 0) return false;
  const kind = draft.kind;
  if (kind !== 'credit' && kind !== 'repayment') return false;
  const amount = typeof draft.amountMinor === 'number' ? draft.amountMinor : NaN;
  if (!isValidAmount(amount)) return false;
  const currency = typeof draft.currency === 'string' ? draft.currency : '';
  if (!isValidIso4217(currency)) return false;
  if (kind === 'repayment' && amount > balanceDue) return false;
  return true;
}

/** Génère un montant arbitraire : mélange d'entiers valides, hors bornes, flottants et NaN. */
const amountArb: fc.Arbitrary<number> = fc.oneof(
  // Entiers dans les bornes valides.
  fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
  // Hors bornes (≤ 0 ou > max).
  fc.integer({ min: -1000, max: 0 }),
  fc.integer({ min: MAX_AMOUNT_MINOR + 1, max: MAX_AMOUNT_MINOR + 1_000_000 }),
  // Flottants (jamais acceptés).
  fc.float({ min: Math.fround(0.1), max: Math.fround(1000.9), noNaN: true }),
  fc.constant(Number.NaN),
);

/** Génère un code devise arbitraire : valide ou invalide. */
const currencyArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...VALID_CURRENCIES),
  fc.constantFrom(...INVALID_CURRENCIES),
  fc.string(),
);

/** Génère un client arbitraire : valide, vide, espaces seuls, ou null. */
const customerArb: fc.Arbitrary<string | null> = fc.oneof(
  fc.uuid(),
  fc.constant(''),
  fc.constant('   '),
  fc.constant(null),
);

/** Génère une nature d'opération arbitraire, dont des valeurs invalides. */
const kindArb: fc.Arbitrary<CreditKind | null | undefined> = fc.constantFrom(
  'credit',
  'repayment',
  null,
  undefined,
);

/** Génère une saisie de crédit/remboursement arbitraire (valide ou non). */
const draftArb: fc.Arbitrary<CreditDraft> = fc.record({
  customerId: customerArb,
  kind: kindArb,
  amountMinor: amountArb,
  currency: currencyArb,
});

/** Solde dû arbitraire en unités mineures (0 = aucun crédit dans la devise). */
const balanceArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: MAX_AMOUNT_MINOR });

describe('Property 57 — Validation crédit / remboursement avec solde (Req. 21.5)', () => {
  // Feature: mobile-expo-rewrite, Property 57: Validation crédit / remboursement avec solde
  it("accepte une opération ssi montant valide + devise ISO 4217 + (crédit ou montant ≤ solde dû) ; sinon rejette avec message", () => {
    fc.assert(
      fc.property(draftArb, balanceArb, (draft, balanceDue) => {
        const result = validateCreditInput(draft, balanceDue);

        // « si et seulement si » : l'acceptation correspond exactement aux règles de la propriété.
        expect(result.valid).toBe(expectedAccept(draft, balanceDue));

        if (result.valid) {
          // Saisie normalisée et conforme.
          expect(isValidAmount(result.value.amountMinor)).toBe(true);
          expect(isValidIso4217(result.value.currency)).toBe(true);
          expect(result.value.customerId.length).toBeGreaterThan(0);
          expect(result.value.customerId).toBe(result.value.customerId.trim());
          if (result.value.kind === 'repayment') {
            // Un remboursement accepté ne dépasse jamais le solde dû.
            expect(result.value.amountMinor).toBeLessThanOrEqual(balanceDue);
          }
        } else {
          // Rejet : un champ fautif et un message non vide nomment la cause (Req. 21.5).
          expect(['client', 'type', 'montant', 'devise', 'remboursement']).toContain(result.field);
          expect(typeof result.message).toBe('string');
          expect(result.message.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
