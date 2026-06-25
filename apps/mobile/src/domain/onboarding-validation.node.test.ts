/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 16 : Validation d'onboarding (tâche 9.6).
 *
 * Feature: mobile-expo-rewrite, Property 16: Validation d'onboarding : pour toute saisie
 * d'onboarding, l'onboarding aboutit si et seulement si tous les champs obligatoires (≤ 3) sont
 * présents et valides ; sinon il est refusé, les données déjà saisies sont conservées, et un
 * message en français nomme le(s) champ(s) fautif(s).
 *
 * **Validates: Requirements 6.3**
 *
 * Logique pure du domaine (`validateOnboarding`, src/domain/onboarding.ts) — aucune I/O. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  MAX_ONBOARDING_REQUIRED_FIELDS,
  ONBOARDING_FIELD_LABELS_FR,
  validateOnboarding,
  type OnboardingFieldId,
  type OnboardingInput,
} from './onboarding';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/**
 * Chaque générateur de champ produit la valeur à injecter ET un drapeau `faulty` connu **par
 * construction** : l'oracle de la propriété ne réutilise donc pas la logique de production, il
 * connaît indépendamment quels champs doivent être considérés fautifs.
 */

// --- Téléphone (+ vérification OTP) ---------------------------------------------------------
/** Numéro plausible : « + » optionnel suivi de 6 à 15 chiffres (aucun séparateur). */
const validPhoneArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom('', '+'),
    fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 6, maxLength: 15 }),
  )
  .map(([prefix, digits]) => prefix + digits.join(''));

/** Numéros invalides : vide, trop courts, non numériques, trop longs. */
const invalidPhoneArb: fc.Arbitrary<string> = fc.constantFrom(
  '',
  '123',
  '12345',
  'abcdef',
  '+',
  '++123456',
  '12345678901234567', // 17 chiffres → hors plage 6–15
);

interface PhoneField {
  readonly phoneNumber: string;
  readonly phoneVerified: boolean;
  readonly faulty: boolean;
}

const phoneFieldArb: fc.Arbitrary<PhoneField> = fc.oneof(
  // Format valide ET vérifié → conforme.
  validPhoneArb.map((p) => ({ phoneNumber: p, phoneVerified: true, faulty: false })),
  // Format valide MAIS non vérifié (OTP) → fautif.
  validPhoneArb.map((p) => ({ phoneNumber: p, phoneVerified: false, faulty: true })),
  // Format invalide (vérifié ou non) → fautif.
  fc
    .tuple(invalidPhoneArb, fc.boolean())
    .map(([p, v]) => ({ phoneNumber: p, phoneVerified: v, faulty: true })),
);

// --- Nom du commerce ------------------------------------------------------------------------
/** Nom valide : longueur après trim comprise entre 1 et 100. */
const validNameArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom('a', 'b', 'c', 'é', 'Z', '1', ' '), { minLength: 1, maxLength: 100 })
  .map((chars) => chars.join(''))
  .filter((s) => {
    const t = s.trim();
    return t.length >= 1 && t.length <= 100;
  });

/** Nom invalide : vide/espaces (trim vide) ou trop long (> 100 après trim). */
const invalidNameArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('', '   ', '\t', '\n  '),
  fc.array(fc.constantFrom('a', 'b'), { minLength: 101, maxLength: 120 }).map((c) => c.join('')),
);

interface NameField {
  readonly commerceName: string;
  readonly faulty: boolean;
}

const nameFieldArb: fc.Arbitrary<NameField> = fc.oneof(
  validNameArb.map((commerceName) => ({ commerceName, faulty: false })),
  invalidNameArb.map((commerceName) => ({ commerceName, faulty: true })),
);

// --- Devise (ISO 4217) ----------------------------------------------------------------------
/** Sous-ensemble de codes ISO 4217 connus de l'application (cf. money.ts). */
const KNOWN_CODES = ['CDF', 'USD', 'EUR', 'XAF', 'XOF', 'ZAR', 'RWF', 'KES', 'GBP', 'JPY', 'CNY'];

/** Devise valide : code connu, éventuellement minuscule ou entouré d'espaces (trim + upper). */
const validCurrencyArb: fc.Arbitrary<string> = fc
  .constantFrom(...KNOWN_CODES)
  .chain((code) => fc.constantFrom(code, code.toLowerCase(), ` ${code} `, ` ${code.toLowerCase()}`));

/** Devise invalide : vide, mauvaise longueur, non lettres, ou code 3 lettres inconnu. */
const invalidCurrencyArb: fc.Arbitrary<string> = fc.constantFrom(
  '',
  '   ',
  'ZZZ',
  'US',
  'USDD',
  '123',
  'AB1',
  'QQQ',
);

interface CurrencyField {
  readonly currency: string;
  readonly faulty: boolean;
}

const currencyFieldArb: fc.Arbitrary<CurrencyField> = fc.oneof(
  validCurrencyArb.map((currency) => ({ currency, faulty: false })),
  invalidCurrencyArb.map((currency) => ({ currency, faulty: true })),
);

/** Saisie d'onboarding générée + ensemble des champs fautifs connus par construction. */
interface OnboardingCase {
  readonly input: OnboardingInput;
  readonly faultyFields: ReadonlySet<OnboardingFieldId>;
}

const onboardingCaseArb: fc.Arbitrary<OnboardingCase> = fc
  .record({ phone: phoneFieldArb, name: nameFieldArb, currency: currencyFieldArb })
  .map(({ phone, name, currency }) => {
    const faulty = new Set<OnboardingFieldId>();
    if (phone.faulty) faulty.add('phoneNumber');
    if (name.faulty) faulty.add('commerceName');
    if (currency.faulty) faulty.add('currency');
    return {
      input: {
        phoneNumber: phone.phoneNumber,
        phoneVerified: phone.phoneVerified,
        commerceName: name.commerceName,
        currency: currency.currency,
      },
      faultyFields: faulty,
    };
  });

describe('Property 16 — Validation d’onboarding (Req. 6.3)', () => {
  // Feature: mobile-expo-rewrite, Property 16: Validation d'onboarding
  it('aboutit ssi tous les champs (≤ 3) sont valides ; sinon refus + champs fautifs nommés en français', () => {
    fc.assert(
      fc.property(onboardingCaseArb, ({ input, faultyFields }) => {
        // Données conservées : la validation est pure et ne mute pas la saisie (Req. 6.3).
        const snapshot = { ...input };

        const result = validateOnboarding(input);

        // « si et seulement si » : succès exactement quand aucun champ n'est fautif.
        const expectedOk = faultyFields.size === 0;
        expect(result.ok).toBe(expectedOk);

        if (result.ok) {
          // Au plus 3 champs obligatoires, tous présents et normalisés.
          expect(result.data.phoneNumber.length).toBeGreaterThan(0);
          expect(result.data.commerceName.length).toBeGreaterThan(0);
          expect(result.data.currency).toBe(result.data.currency.toUpperCase());
        } else {
          // Refus : au moins une erreur, jamais plus que le nombre de champs obligatoires.
          expect(result.errors.length).toBeGreaterThanOrEqual(1);
          expect(result.errors.length).toBeLessThanOrEqual(MAX_ONBOARDING_REQUIRED_FIELDS);

          // Les champs fautifs nommés correspondent EXACTEMENT à l'ensemble attendu.
          const namedFields = new Set(result.errors.map((e) => e.field));
          expect([...namedFields].sort()).toEqual([...faultyFields].sort());

          // Chaque erreur nomme le champ via son libellé français et porte un message non vide.
          for (const e of result.errors) {
            expect(e.label).toBe(ONBOARDING_FIELD_LABELS_FR[e.field]);
            expect(e.message.trim().length).toBeGreaterThan(0);
          }
        }

        // La saisie d'origine n'a pas été modifiée.
        expect(input).toEqual(snapshot);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
