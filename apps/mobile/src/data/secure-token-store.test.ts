/**
 * Tests unitaires de `SecureTokenStore` (tâche 4.2 — Req. 5.1, 5.2).
 *
 * Les modules natifs `expo-secure-store` / `expo-crypto` ne s'exécutent pas sous Jest/Node : ces
 * tests valident donc le contrat via `InMemorySecureTokenStore` (même interface, sans natif).
 * Ce fichier n'implémente AUCUNE propriété de conception numérotée (les Property 13/14
 * relèvent des tâches 9.3 / 9.4).
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  InMemorySecureTokenStore,
  RedactableAuthTokens,
  TOKEN_REDACTION_MARKER,
  type AuthTokens,
  type SecureTokenStore,
} from './secure-token-store';

const SAMPLE: AuthTokens = {
  accessToken: 'access-abc-123',
  refreshToken: 'refresh-xyz-789',
  expiresAt: 1_700_000_000_000,
};

describe('SecureTokenStore (InMemory) — tokens', () => {
  let store: SecureTokenStore;

  beforeEach(() => {
    store = new InMemorySecureTokenStore();
  });

  it('renvoie null lorsqu’aucun token n’est stocké', async () => {
    expect(await store.getTokens()).toBeNull();
  });

  it('écrit puis relit les tokens (round-trip)', async () => {
    await store.setTokens(SAMPLE);
    expect(await store.getTokens()).toEqual(SAMPLE);
  });

  it('écrase les tokens lors d’une nouvelle écriture', async () => {
    await store.setTokens(SAMPLE);
    const next: AuthTokens = { ...SAMPLE, accessToken: 'access-rotated' };
    await store.setTokens(next);
    expect(await store.getTokens()).toEqual(next);
  });

  it('efface les tokens via clear()', async () => {
    await store.setTokens(SAMPLE);
    await store.clear();
    expect(await store.getTokens()).toBeNull();
  });
});

describe('SecureTokenStore (InMemory) — clé de chiffrement DB', () => {
  let store: SecureTokenStore;

  beforeEach(() => {
    store = new InMemorySecureTokenStore();
  });

  it('génère une clé de 256 bits (64 caractères hexadécimaux)', async () => {
    const key = await store.getOrCreateDbKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it('renvoie la même clé aux appels suivants (persistance)', async () => {
    const first = await store.getOrCreateDbKey();
    const second = await store.getOrCreateDbKey();
    expect(second).toBe(first);
  });

  it('est idempotente sous appels concurrents (aucune double génération)', async () => {
    const [a, b, c] = await Promise.all([
      store.getOrCreateDbKey(),
      store.getOrCreateDbKey(),
      store.getOrCreateDbKey(),
    ]);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it('génère des clés distinctes entre deux installations (instances)', async () => {
    const keyA = await new InMemorySecureTokenStore().getOrCreateDbKey();
    const keyB = await new InMemorySecureTokenStore().getOrCreateDbKey();
    expect(keyA).not.toBe(keyB);
  });
});

describe('RedactableAuthTokens — masquage (préparation Property 14 / tâche 9.4)', () => {
  it('expose les valeurs réelles via les accesseurs', () => {
    const t = new RedactableAuthTokens(SAMPLE);
    expect(t.accessToken).toBe(SAMPLE.accessToken);
    expect(t.refreshToken).toBe(SAMPLE.refreshToken);
    expect(t.expiresAt).toBe(SAMPLE.expiresAt);
  });

  it('masque les valeurs dans JSON.stringify (toJSON)', () => {
    const serialized = JSON.stringify(new RedactableAuthTokens(SAMPLE));
    expect(serialized).toContain(TOKEN_REDACTION_MARKER);
    expect(serialized).not.toContain(SAMPLE.accessToken);
    expect(serialized).not.toContain(SAMPLE.refreshToken);
  });

  it('masque les valeurs dans toString()', () => {
    const text = `${new RedactableAuthTokens(SAMPLE)}`;
    expect(text).toContain(TOKEN_REDACTION_MARKER);
    expect(text).not.toContain(SAMPLE.accessToken);
    expect(text).not.toContain(SAMPLE.refreshToken);
  });
});
