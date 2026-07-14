/**
 * SecureTokenStore — stockage sécurisé des tokens d'authentification et de la clé de
 * chiffrement de la base locale (tâche 4.2, Req. 5.1, 5.2).
 *
 * Piliers de sécurité appliqués (steering `security.md`, design.md) :
 *   - Les tokens (accès + rafraîchissement) sont lus/écrits **exclusivement** via
 *     `expo-secure-store` (adossé au Keystore Android), sans aucun autre mécanisme de
 *     persistance (Req. 5.1, 5.2).
 *   - La clé de chiffrement de la `LocalDatabase` (256 bits) est générée au premier lancement
 *     via `expo-crypto` (octets aléatoires cryptographiques), conservée dans le Stockage_Securise,
 *     et renvoyée telle quelle aux appels suivants — elle alimente `LocalDatabase.open()` (tâche 4.1).
 *   - La valeur des tokens ne doit jamais fuiter dans un log/une sérialisation. Le type
 *     `AuthTokens` est manipulé de façon à rendre le masquage faisable : le wrapper
 *     `RedactableAuthTokens` masque les valeurs dans `toString`/`toJSON` (le masquage exhaustif
 *     — Property 14 — est validé par la tâche 9.4).
 *
 * NOTE D'IMPLÉMENTATION — tests :
 *   Les modules natifs d'`expo-secure-store` / `expo-crypto` ne s'exécutent pas sous Jest/Node.
 *   On fournit donc `InMemorySecureTokenStore`, une implémentation en mémoire de la même
 *   interface, destinée **uniquement aux tests** (et aux harnais offline). Le code métier
 *   dépend de l'interface `SecureTokenStore`, jamais de l'implémentation concrète.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/** Marqueur de masquage substitué à la valeur réelle d'un token dans toute représentation. */
export const TOKEN_REDACTION_MARKER = '«token-masqué»';

/**
 * Tokens d'authentification persistés dans le Stockage_Securise.
 * Montants/horodatages en entiers ; valeurs de tokens opaques. Type immuable (`readonly`).
 */
export interface AuthTokens {
  /** Token d'accès JWT (court terme). */
  readonly accessToken: string;
  /** Token de rafraîchissement (long terme). */
  readonly refreshToken: string;
  /** Échéance d'expiration du token d'accès, en millisecondes epoch. */
  readonly expiresAt: number;
}

/**
 * Wrapper rendant le masquage des tokens faisable (Req. 5.3, 5.4 ; Property 14 / tâche 9.4).
 *
 * Les valeurs réelles restent accessibles via les accesseurs pour le code qui en a besoin
 * (en-têtes Authorization, rafraîchissement), mais toute conversion en chaîne (`toString`) ou
 * sérialisation (`toJSON`, donc `JSON.stringify`) substitue un marqueur de masquage et
 * n'expose aucun caractère de la valeur réelle.
 */
export class RedactableAuthTokens implements AuthTokens {
  constructor(private readonly tokens: AuthTokens) {}

  get accessToken(): string {
    return this.tokens.accessToken;
  }

  get refreshToken(): string {
    return this.tokens.refreshToken;
  }

  get expiresAt(): number {
    return this.tokens.expiresAt;
  }

  /** Représentation sérialisée masquée (utilisée par `JSON.stringify`). */
  toJSON(): { accessToken: string; refreshToken: string; expiresAt: number } {
    return {
      accessToken: TOKEN_REDACTION_MARKER,
      refreshToken: TOKEN_REDACTION_MARKER,
      expiresAt: this.tokens.expiresAt,
    };
  }

  /** Représentation textuelle masquée (utilisée par interpolation/log). */
  toString(): string {
    return `AuthTokens(accessToken=${TOKEN_REDACTION_MARKER}, refreshToken=${TOKEN_REDACTION_MARKER}, expiresAt=${this.tokens.expiresAt})`;
  }
}

/**
 * Stockage sécurisé des tokens et de la clé de chiffrement de la base locale.
 * (Reprend l'interface définie dans design.md § Couche Data.)
 */
export interface SecureTokenStore {
  /** Écrit les tokens d'authentification — `expo-secure-store` uniquement. */
  setTokens(t: AuthTokens): Promise<void>;
  /** Relit les tokens, ou `null` si aucun token n'est stocké. */
  getTokens(): Promise<AuthTokens | null>;
  /** Efface les tokens stockés (déconnexion / échec OTP). */
  clear(): Promise<void>;
  /** Renvoie la clé de chiffrement DB (256 bits), en la générant au premier appel. */
  getOrCreateDbKey(): Promise<string>;
}

// --- Clés de stockage (espace de noms applicatif) ------------------------------------------
const TOKENS_KEY = 'opaysbiz.auth.tokens';
const DB_KEY_KEY = 'opaysbiz.db.encryption-key';

/** Taille de la clé de chiffrement de la base locale : 32 octets = 256 bits. */
const DB_KEY_BYTES = 32;

/** Options Stockage_Securise : entrée accessible appareil déverrouillé (adossé au Keystore). */
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED,
};

/** Convertit un tableau d'octets en chaîne hexadécimale minuscule (2 caractères par octet). */
function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return hex;
}

/** Désérialise et valide un payload JSON de tokens ; renvoie `null` si non conforme. */
function parseStoredTokens(raw: string | null): AuthTokens | null {
  if (raw == null || raw.length === 0) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const candidate = parsed as Partial<AuthTokens>;
  if (
    typeof candidate.accessToken !== 'string' ||
    typeof candidate.refreshToken !== 'string' ||
    typeof candidate.expiresAt !== 'number'
  ) {
    return null;
  }
  return {
    accessToken: candidate.accessToken,
    refreshToken: candidate.refreshToken,
    expiresAt: candidate.expiresAt,
  };
}

/** Sérialise les tokens pour le stockage (uniquement les champs attendus). */
function serializeTokens(t: AuthTokens): string {
  return JSON.stringify({
    accessToken: t.accessToken,
    refreshToken: t.refreshToken,
    expiresAt: t.expiresAt,
  });
}

/**
 * Implémentation concrète adossée à `expo-secure-store` (Keystore Android) et `expo-crypto`.
 *
 * Aucune autre persistance n'est sollicitée (Req. 5.2). La génération de la clé DB est
 * idempotente au sein d'une instance grâce à une promesse en vol partagée (évite toute
 * double génération en cas d'appels concurrents au premier lancement).
 */
export class ExpoSecureTokenStore implements SecureTokenStore {
  private dbKeyPromise: Promise<string> | null = null;

  async setTokens(t: AuthTokens): Promise<void> {
    await SecureStore.setItemAsync(TOKENS_KEY, serializeTokens(t), SECURE_OPTIONS);
  }

  async getTokens(): Promise<AuthTokens | null> {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY, SECURE_OPTIONS);
    return parseStoredTokens(raw);
  }

  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(TOKENS_KEY, SECURE_OPTIONS);
  }

  getOrCreateDbKey(): Promise<string> {
    if (this.dbKeyPromise === null) {
      this.dbKeyPromise = this.resolveDbKey();
    }
    return this.dbKeyPromise;
  }

  private async resolveDbKey(): Promise<string> {
    const existing = await SecureStore.getItemAsync(DB_KEY_KEY, SECURE_OPTIONS);
    if (existing != null && existing.length > 0) {
      return existing;
    }
    // Premier lancement : 256 bits d'aléa cryptographique → clé hexadécimale (64 caractères).
    const bytes = await Crypto.getRandomBytesAsync(DB_KEY_BYTES);
    const key = bytesToHex(bytes);
    await SecureStore.setItemAsync(DB_KEY_KEY, key, SECURE_OPTIONS);
    return key;
  }
}

/**
 * Implémentation en mémoire de `SecureTokenStore` — **réservée aux tests** et harnais offline.
 *
 * Reproduit fidèlement le contrat de l'implémentation concrète (stockage exclusif des tokens,
 * génération idempotente d'une clé DB 256 bits) sans dépendre d'un module natif. La clé est
 * tirée via `globalThis.crypto.getRandomValues` lorsqu'il est disponible (Node ≥ 18 / navigateur),
 * avec repli sur `Math.random` (acceptable uniquement en contexte de test).
 */
export class InMemorySecureTokenStore implements SecureTokenStore {
  private readonly store = new Map<string, string>();
  private dbKeyPromise: Promise<string> | null = null;

  async setTokens(t: AuthTokens): Promise<void> {
    this.store.set(TOKENS_KEY, serializeTokens(t));
  }

  async getTokens(): Promise<AuthTokens | null> {
    return parseStoredTokens(this.store.get(TOKENS_KEY) ?? null);
  }

  async clear(): Promise<void> {
    this.store.delete(TOKENS_KEY);
  }

  getOrCreateDbKey(): Promise<string> {
    if (this.dbKeyPromise === null) {
      this.dbKeyPromise = this.resolveDbKey();
    }
    return this.dbKeyPromise;
  }

  private async resolveDbKey(): Promise<string> {
    const existing = this.store.get(DB_KEY_KEY);
    if (existing != null && existing.length > 0) {
      return existing;
    }
    const key = randomHex(DB_KEY_BYTES);
    this.store.set(DB_KEY_KEY, key);
    return key;
  }
}

/** Génère `byteCount` octets aléatoires sous forme hexadécimale (test only). */
function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  const maybeCrypto = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } })
    .crypto;
  if (maybeCrypto?.getRandomValues) {
    maybeCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}
