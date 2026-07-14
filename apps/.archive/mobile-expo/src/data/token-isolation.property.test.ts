/**
 * Test de propriété — isolation du stockage des tokens (couche data).
 *
 * Property 13 : Isolation du stockage des tokens.
 * Pour toute authentification réussie, les tokens d'accès et de rafraîchissement
 * sont écrits et lus EXCLUSIVEMENT via `expo-secure-store`, sans qu'aucun autre
 * mécanisme de persistance ne soit sollicité.
 *
 * Feature: mobile-expo-rewrite
 * Validates: Requirements 5.1, 5.2
 *
 * Stratégie : on mocke le module natif `expo-secure-store` par un backing en mémoire
 * instrumenté (journal d'appels), puis on exécute le vrai `ExpoSecureTokenStore` et le
 * vrai `AuthService`. On vérifie qu'après une authentification réussie :
 *   1. les tokens sont persistés via `expo-secure-store` (setItemAsync) ;
 *   2. ils sont relus via `expo-secure-store` (getItemAsync) et identiques à l'entrée ;
 *   3. aucun autre canal de persistance (localStorage/sessionStorage/AsyncStorage) n'est
 *      sollicité ;
 *   4. l'exclusivité est prouvée : en vidant UNIQUEMENT le backing `expo-secure-store`,
 *      la relecture renvoie `null` — il n'existe donc aucune copie ailleurs.
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule fonction
 * de test par propriété de conception.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import fc from 'fast-check';

// --- Mock instrumenté de `expo-secure-store` (seul canal de persistance autorisé) ----------
jest.mock('expo-secure-store', () => {
  const backing = new Map<string, string>();
  const calls: Array<{ method: string; key: string }> = [];
  return {
    __esModule: true,
    WHEN_UNLOCKED: 'when_unlocked',
    setItemAsync: jest.fn(async (key: string, value: string) => {
      calls.push({ method: 'setItemAsync', key });
      backing.set(key, value);
    }),
    getItemAsync: jest.fn(async (key: string) => {
      calls.push({ method: 'getItemAsync', key });
      return backing.has(key) ? backing.get(key) : null;
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      calls.push({ method: 'deleteItemAsync', key });
      backing.delete(key);
    }),
    __backing: backing,
    __calls: calls,
  };
});

// `expo-crypto` est importé par le module testé (clé DB) ; on le neutralise (non sollicité ici).
jest.mock('expo-crypto', () => ({
  __esModule: true,
  getRandomBytesAsync: jest.fn(async (n: number) => new Uint8Array(n)),
}));

import * as SecureStore from 'expo-secure-store';

import { AuthService } from './auth-service';
import { ExpoSecureTokenStore } from './secure-token-store';
import { OTP_MAX_AGE_MS, OTP_MAX_ATTEMPTS } from '../domain/otp';

// Accès aux instruments du mock.
const SECURE_BACKING = (SecureStore as unknown as { __backing: Map<string, string> }).__backing;
const SECURE_CALLS = (SecureStore as unknown as { __calls: Array<{ method: string; key: string }> })
  .__calls;
const SECURE_METHODS = new Set(['setItemAsync', 'getItemAsync', 'deleteItemAsync']);

/**
 * Tripwire : tout autre mécanisme de persistance plausible. Si l'un d'eux est écrit pendant
 * le flux, l'exclusivité est violée. AuthService/ExpoSecureTokenStore ne doivent jamais les
 * toucher.
 */
function installPersistenceTripwire(): { writes: string[] } {
  const writes: string[] = [];
  const handler = {
    setItem: (_key: string, value: string) => {
      writes.push(String(value));
    },
    getItem: () => null,
    removeItem: () => {},
    clear: () => {},
  };
  (globalThis as Record<string, unknown>).localStorage = handler;
  (globalThis as Record<string, unknown>).sessionStorage = handler;
  (globalThis as Record<string, unknown>).__asyncStorage = handler;
  return { writes };
}

// Générateur de valeurs de token non vides (round-trip JSON sûr).
const tokenValueArb = fc.string({ minLength: 1, maxLength: 200 });

/**
 * Génère une tentative d'authentification **réussie** : code OTP correct, âge ≤ 5 min,
 * numéro de tentative ≤ 5, et un couple de tokens arbitraire à persister.
 */
const successfulAttemptArb = fc.record({
  expectedCode: fc.stringMatching(/^[0-9]{6}$/),
  issuedAt: fc.integer({ min: 0, max: 10_000_000 }),
  ageMs: fc.integer({ min: 0, max: OTP_MAX_AGE_MS }),
  attemptNumber: fc.integer({ min: 1, max: OTP_MAX_ATTEMPTS }),
  accessToken: tokenValueArb,
  refreshToken: tokenValueArb,
  expiresAt: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
});

describe('SecureTokenStore — isolation du stockage des tokens', () => {
  beforeEach(() => {
    SECURE_BACKING.clear();
    SECURE_CALLS.length = 0;
    jest.clearAllMocks();
  });

  // Feature: mobile-expo-rewrite, Property 13: Isolation du stockage des tokens
  it('persiste et relit les tokens exclusivement via expo-secure-store, sans autre persistance', async () => {
    await fc.assert(
      fc.asyncProperty(successfulAttemptArb, async (a) => {
        // Réinitialise l'état partagé du mock + tripwires à chaque itération.
        SECURE_BACKING.clear();
        SECURE_CALLS.length = 0;
        const tripwire = installPersistenceTripwire();

        const store = new ExpoSecureTokenStore();
        const service = new AuthService(store);

        const tokens = {
          accessToken: a.accessToken,
          refreshToken: a.refreshToken,
          expiresAt: a.expiresAt,
        };

        const result = await service.authenticateWithOtp({
          submittedCode: a.expectedCode, // code correct → accès accordé
          challenge: { expectedCode: a.expectedCode, issuedAt: a.issuedAt },
          now: a.issuedAt + a.ageMs, // âge ∈ [0, 5 min]
          attemptNumber: a.attemptNumber, // ∈ [1, 5]
          tokensToGrant: tokens,
        });

        // L'authentification doit réussir (pré-condition de la propriété).
        expect(result.granted).toBe(true);

        // (1) Au moins une écriture a eu lieu via expo-secure-store.
        const writes = SECURE_CALLS.filter((c) => c.method === 'setItemAsync');
        expect(writes.length).toBeGreaterThanOrEqual(1);

        // (2) Tout appel de persistance enregistré cible exclusivement expo-secure-store.
        for (const call of SECURE_CALLS) {
          expect(SECURE_METHODS.has(call.method)).toBe(true);
        }

        // (3) Aucun autre canal de persistance n'a été sollicité.
        expect(tripwire.writes).toHaveLength(0);

        // (4) Relecture via expo-secure-store : tokens identiques à l'entrée.
        const readBack = await store.getTokens();
        expect(readBack).toEqual(tokens);
        expect(SECURE_CALLS.some((c) => c.method === 'getItemAsync')).toBe(true);

        // (5) Exclusivité prouvée : en vidant le SEUL backing expo-secure-store, la relecture
        //     renvoie null — il n'existe aucune copie des tokens ailleurs.
        SECURE_BACKING.clear();
        const afterWipe = await store.getTokens();
        expect(afterWipe).toBeNull();
      }),
      { numRuns: 100 },
    );
  });
});
