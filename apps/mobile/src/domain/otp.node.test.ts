/**
 * @jest-environment node
 *
 * Test de propriété — Décision d'accès OTP (domaine pur, tâche 9.2).
 *
 * Feature: mobile-expo-rewrite, Property 15: Pour tout code OTP saisi, temps écoulé et compteur
 * de tentatives, l'accès est accordé si et seulement si le code est correct, à 6 chiffres,
 * l'âge ≤ 5 minutes, et le nombre de tentatives consécutives ≤ 5 ; sinon l'accès est refusé et
 * aucun token n'est conservé dans le Stockage_Securise.
 *
 * Validates: Requirements 5.5, 5.6
 *
 * ─── Portée ────────────────────────────────────────────────────────────────────────────────
 *   `decideOtpAccess` est la logique **pure** de décision : elle renvoie « accordé » ou
 *   « refusé + motif » sans aucune I/O. La garantie « aucun token conservé en cas de refus »
 *   relève de l'orchestration (AuthService) et des Property 13/14 ; ici on vérifie le cœur
 *   décisionnel, c.-à-d. l'**équivalence stricte** entre l'octroi et la conjonction des quatre
 *   conditions métier (code correct ∧ format 6 chiffres ∧ âge ∈ [0, 5 min] ∧ tentatives ≤ 5).
 *
 * ─── Environnement « node » ────────────────────────────────────────────────────────────────
 *   Domaine pur sans dépendance native ni navigateur : on exécute ce test dans le projet Jest
 *   « node » (convention de nommage `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  decideOtpAccess,
  OTP_MAX_AGE_MS,
  OTP_MAX_ATTEMPTS,
  type OtpVerificationInput,
} from './otp';

/** Format OTP de référence indépendant du domaine : exactement 6 chiffres décimaux. */
const SIX_DIGITS = /^[0-9]{6}$/;

/**
 * Oracle indépendant de la condition d'octroi (« si et seulement si »).
 *
 * Réimplémente la règle métier de manière déclarative, sans réutiliser le code de production,
 * de sorte qu'une divergence de `decideOtpAccess` soit détectée.
 */
function shouldGrant(input: OtpVerificationInput): boolean {
  const { submittedCode, challenge, now, attemptNumber } = input;
  const attemptsOk =
    Number.isInteger(attemptNumber) && attemptNumber >= 1 && attemptNumber <= OTP_MAX_ATTEMPTS;
  const formatOk = SIX_DIGITS.test(submittedCode);
  const ageMs = now - challenge.issuedAt;
  const ageOk = ageMs >= 0 && ageMs <= OTP_MAX_AGE_MS;
  const codeOk = SIX_DIGITS.test(challenge.expectedCode) && submittedCode === challenge.expectedCode;
  return attemptsOk && formatOk && ageOk && codeOk;
}

/** Code à 6 chiffres bien formé (couvre tout l'espace 000000..999999). */
const sixDigitArb = fc.integer({ min: 0, max: 999_999 }).map((n) => n.toString().padStart(6, '0'));

/** Code saisi/attendu arbitraire : tantôt bien formé, tantôt de format invalide. */
const codeArb = fc.oneof(
  sixDigitArb,
  fc.string({ maxLength: 8 }), // souvent format invalide (lettres, longueur ≠ 6, vide…)
  fc.constant(''),
  fc.constant('12345'), // 5 chiffres
  fc.constant('1234567'), // 7 chiffres
  fc.constant('12 456'), // espace
);

/**
 * Générateur intelligent d'entrées : il biaise vers des cas réellement « accordables » (en
 * réutilisant le code attendu et en ciblant des âges/tentatives valides) tout en couvrant
 * largement les frontières (âge négatif, exactement 5 min, 5 min + 1, tentatives 0/1/5/6).
 */
const inputArb: fc.Arbitrary<OtpVerificationInput> = fc
  .record({
    expectedCode: codeArb,
    useExpected: fc.boolean(),
    otherSubmitted: codeArb,
    issuedAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
    ageOffset: fc.oneof(
      fc.constant(0),
      fc.constant(OTP_MAX_AGE_MS),
      fc.constant(OTP_MAX_AGE_MS + 1),
      fc.constant(-1),
      fc.integer({ min: -60_000, max: OTP_MAX_AGE_MS + 60_000 }),
    ),
    attemptNumber: fc.oneof(
      fc.integer({ min: -2, max: 8 }),
      fc.constant(1),
      fc.constant(OTP_MAX_ATTEMPTS),
      fc.constant(OTP_MAX_ATTEMPTS + 1),
      fc.double({ min: 0, max: 8, noNaN: true }), // non-entiers : doivent être refusés
    ),
  })
  .map((r) => ({
    submittedCode: r.useExpected ? r.expectedCode : r.otherSubmitted,
    challenge: { expectedCode: r.expectedCode, issuedAt: r.issuedAt },
    now: r.issuedAt + r.ageOffset,
    attemptNumber: r.attemptNumber,
  }));

describe('Property 15 — Décision d\'accès OTP', () => {
  it('accorde l\'accès si et seulement si code correct ∧ 6 chiffres ∧ âge ≤ 5 min ∧ tentatives ≤ 5', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const decision = decideOtpAccess(input);
        const expected = shouldGrant(input);

        // Équivalence stricte (« si et seulement si ») entre l'octroi et la conjonction métier.
        expect(decision.granted).toBe(expected);

        // Cohérence structurelle du type somme : un refus porte toujours un motif explicite,
        // un octroi n'en porte aucun.
        if (decision.granted) {
          expect(decision).not.toHaveProperty('reason');
        } else {
          expect(decision.reason).toBeDefined();
        }
      }),
      { numRuns: 300 },
    );
  });
});
