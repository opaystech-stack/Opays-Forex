/**
 * Test de propriété — masquage des tokens (redaction) (domaine sécurité).
 *
 * Property 14 : Masquage des tokens (redaction).
 * Pour tout token et tout objet le contenant, sa conversion en chaîne
 * (toString / JSON), tout message affiché et toute entrée de journal
 * contiennent un marqueur de masquage et AUCUN caractère de la valeur réelle
 * du token.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 5.3, 5.4
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule
 * fonction de test par propriété de conception.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  RedactableAuthTokens,
  TOKEN_REDACTION_MARKER,
  type AuthTokens,
} from './secure-token-store';

/**
 * Alphabet distinctif pour les valeurs de tokens générées.
 *
 * Ces caractères sont volontairement choisis pour être ABSENTS de toute la
 * « charpente » des représentations masquées : le marqueur «token-masqué», les
 * libellés (`AuthTokens`, `accessToken`, `refreshToken`, `expiresAt`), les clés
 * JSON et les textes des messages/journaux ci-dessous (« session », « tokens »,
 * « AUTH », « Connexion réussie », etc.). Cela rend littéralement vérifiable le
 * « AUCUN caractère de la valeur réelle » : si un seul caractère du token
 * apparaît dans une représentation, c'est nécessairement une fuite.
 */
const SAFE_TOKEN_CHARS =
  'bdgjlvwyzBDGJLMVWYZ'.split('').filter((c, i, a) => a.indexOf(c) === i);

/** Génère une valeur de token non vide tirée de l'alphabet distinctif. */
const tokenValueArb: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...SAFE_TOKEN_CHARS), { minLength: 1, maxLength: 40 })
  .map((chars) => chars.join(''));

/** Génère un objet `AuthTokens` complet (valeurs sensibles distinctives). */
const authTokensArb: fc.Arbitrary<AuthTokens> = fc.record({
  accessToken: tokenValueArb,
  refreshToken: tokenValueArb,
  expiresAt: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
});

describe('SecureTokenStore — masquage des tokens', () => {
  // Feature: mobile-expo-rewrite, Property 14: Masquage des tokens (redaction)
  it('toute représentation (toString/JSON, message, journal) contient le marqueur et aucun caractère de la valeur réelle du token', () => {
    fc.assert(
      fc.property(authTokensArb, (tokens) => {
        const wrapper = new RedactableAuthTokens(tokens);

        // Caractères réels qui ne doivent JAMAIS fuiter (union access + refresh).
        const secretChars = new Set(
          (tokens.accessToken + tokens.refreshToken).split(''),
        );

        // Différentes surfaces d'exposition d'un token :
        const representations: readonly string[] = [
          // 1. Conversion en chaîne (toString) via interpolation.
          `${wrapper}`,
          wrapper.toString(),
          // 2. Sérialisation JSON directe du wrapper.
          JSON.stringify(wrapper),
          // 3. Objet quelconque CONTENANT le token, sérialisé en JSON.
          JSON.stringify({
            session: { user: 'commerce', tokens: wrapper },
            note: 'session en cours',
          }),
          // 4. Entrée de journal (log) interpolant le token.
          `[AUTH] tokens reçus: ${wrapper}`,
          // 5. Message affiché à l'écran interpolant le token.
          `Connexion réussie. ${wrapper}`,
        ];

        for (const repr of representations) {
          // Le marqueur de masquage est présent.
          expect(repr).toContain(TOKEN_REDACTION_MARKER);

          // Les valeurs réelles complètes n'apparaissent pas.
          expect(repr.includes(tokens.accessToken)).toBe(false);
          expect(repr.includes(tokens.refreshToken)).toBe(false);

          // AUCUN caractère de la valeur réelle du token n'apparaît.
          for (const ch of secretChars) {
            expect(repr.includes(ch)).toBe(false);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
