/**
 * Tests unitaires de `AuthService` (tâche 9.1 — Req. 5.3, 5.4, 5.5, 5.6, 5.7).
 *
 * On valide l'orchestration décision OTP → persistance sécurisée via `InMemorySecureTokenStore`
 * (même interface que l'implémentation native, sans module natif) et un store défaillant pour le
 * scénario d'échec du Stockage_Securise. Ce fichier n'implémente AUCUNE propriété numérotée.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  AuthService,
  OTP_VERIFICATION_ERROR_FR,
  SECURE_STORE_ERROR_FR,
  type OtpAuthAttempt,
} from './auth-service';
import {
  InMemorySecureTokenStore,
  TOKEN_REDACTION_MARKER,
  type AuthTokens,
  type SecureTokenStore,
} from './secure-token-store';

const ISSUED_AT = 1_700_000_000_000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;

const TOKENS: AuthTokens = {
  accessToken: 'access-secret-abc',
  refreshToken: 'refresh-secret-xyz',
  expiresAt: ISSUED_AT + 3_600_000,
};

function attempt(overrides: Partial<OtpAuthAttempt> = {}): OtpAuthAttempt {
  return {
    submittedCode: '123456',
    challenge: { expectedCode: '123456', issuedAt: ISSUED_AT },
    now: ISSUED_AT,
    attemptNumber: 1,
    tokensToGrant: TOKENS,
    ...overrides,
  };
}

describe('AuthService — succès', () => {
  let store: SecureTokenStore;
  let service: AuthService;

  beforeEach(() => {
    store = new InMemorySecureTokenStore();
    service = new AuthService(store);
  });

  it('accorde l’accès et persiste les tokens dans le Stockage_Securise', async () => {
    const result = await service.authenticateWithOtp(attempt());
    expect(result.granted).toBe(true);
    expect(await store.getTokens()).toEqual(TOKENS);
  });

  it('renvoie des tokens masqués à la sérialisation (Req. 5.3, 5.4)', async () => {
    const result = await service.authenticateWithOtp(attempt());
    expect(result.granted).toBe(true);
    if (!result.granted) return;
    // Accesseurs : valeurs réelles disponibles pour le code applicatif.
    expect(result.tokens.accessToken).toBe(TOKENS.accessToken);
    // Sérialisation : valeurs masquées, aucun caractère réel exposé.
    const serialized = JSON.stringify(result.tokens);
    expect(serialized).toContain(TOKEN_REDACTION_MARKER);
    expect(serialized).not.toContain(TOKENS.accessToken);
    expect(serialized).not.toContain(TOKENS.refreshToken);
  });
});

describe('AuthService — refus OTP (aucun token conservé)', () => {
  let store: SecureTokenStore;
  let service: AuthService;

  beforeEach(() => {
    store = new InMemorySecureTokenStore();
    service = new AuthService(store);
  });

  it('refuse un code incorrect avec message FR et ne conserve aucun token', async () => {
    const result = await service.authenticateWithOtp(attempt({ submittedCode: '000000' }));
    expect(result).toEqual({
      granted: false,
      reason: 'incorrect_code',
      message: OTP_VERIFICATION_ERROR_FR,
    });
    expect(await store.getTokens()).toBeNull();
  });

  it('refuse un code expiré et ne conserve aucun token', async () => {
    const result = await service.authenticateWithOtp(
      attempt({ now: ISSUED_AT + FIVE_MINUTES_MS + 1 }),
    );
    expect(result.granted).toBe(false);
    if (result.granted) return;
    expect(result.reason).toBe('expired');
    expect(result.message).toBe(OTP_VERIFICATION_ERROR_FR);
    expect(await store.getTokens()).toBeNull();
  });

  it('refuse au-delà de 5 tentatives et ne conserve aucun token', async () => {
    const result = await service.authenticateWithOtp(attempt({ attemptNumber: 6 }));
    expect(result.granted).toBe(false);
    if (result.granted) return;
    expect(result.reason).toBe('too_many_attempts');
    expect(await store.getTokens()).toBeNull();
  });

  it('efface tout token résiduel lors d’un refus OTP', async () => {
    await store.setTokens(TOKENS);
    const result = await service.authenticateWithOtp(attempt({ submittedCode: '999999' }));
    expect(result.granted).toBe(false);
    expect(await store.getTokens()).toBeNull();
  });
});

describe('AuthService — échec du Stockage_Securise (Req. 5.7)', () => {
  /** Store qui échoue à l'écriture, pour simuler une panne du Stockage_Securise. */
  class FailingWriteStore implements SecureTokenStore {
    cleared = false;
    async setTokens(): Promise<void> {
      throw new Error('secure store unavailable');
    }
    async getTokens(): Promise<AuthTokens | null> {
      return null;
    }
    async clear(): Promise<void> {
      this.cleared = true;
    }
    async getOrCreateDbKey(): Promise<string> {
      return 'k';
    }
  }

  it('refuse l’accès avec message FR sans exposer la valeur du token', async () => {
    const store = new FailingWriteStore();
    const service = new AuthService(store);
    const result = await service.authenticateWithOtp(attempt());
    expect(result.granted).toBe(false);
    if (result.granted) return;
    expect(result.reason).toBe('secure_store_failure');
    expect(result.message).toBe(SECURE_STORE_ERROR_FR);
    // Le message ne contient jamais la valeur réelle du token.
    expect(result.message).not.toContain(TOKENS.accessToken);
    expect(result.message).not.toContain(TOKENS.refreshToken);
    // Aucun token laissé : effacement défensif déclenché.
    expect(store.cleared).toBe(true);
  });

  it('absorbe une erreur d’effacement lors d’un refus OTP (best-effort)', async () => {
    class FailingClearStore extends FailingWriteStore {
      async clear(): Promise<void> {
        throw new Error('clear failed');
      }
    }
    const service = new AuthService(new FailingClearStore());
    // Refus OTP : safeClear absorbe l'erreur, le résultat reste un refus OTP propre.
    const result = await service.authenticateWithOtp(attempt({ submittedCode: '111111' }));
    expect(result).toEqual({
      granted: false,
      reason: 'incorrect_code',
      message: OTP_VERIFICATION_ERROR_FR,
    });
  });
});
