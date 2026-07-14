/**
 * Résolveur de Design_Tokens (Req. 18.3).
 *
 * Récupère une valeur de token par sa **clé en notation pointée** (ex. « color.accent »,
 * « elevation.medium ») depuis la source unique `packages/design-system/tokens.ts`.
 *
 * Garanties :
 *  - renvoie **toujours** un token défini : si la clé est absente (ou résout vers `undefined`),
 *    le **repli par défaut** fourni est retourné ;
 *  - **journalise** l'anomalie lorsqu'une clé est absente (sans exposer de secret) ;
 *  - ne **lève jamais** d'exception et ne **bloque jamais** l'écran.
 *
 * Ce résolveur est la seule porte d'accès robuste aux tokens : il permet à l'UI de survivre à
 * un token manquant (montée de version de la charte, divergence mobile/web) sans crash.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 18.2, 18.3
 */
import { tokens } from '@opaysbiz/design-system';

/** Signature d'un journal d'anomalie (injectable pour les tests). */
export type TokenAnomalyLogger = (message: string) => void;

/** Journal par défaut : avertissement console, sans interruption. */
const defaultLogger: TokenAnomalyLogger = (message) => {
  // eslint-disable-next-line no-console
  console.warn(message);
};

let activeLogger: TokenAnomalyLogger = defaultLogger;

/**
 * Remplace le journal d'anomalie (utile pour les tests). Sans argument, restaure le défaut.
 */
export function setTokenAnomalyLogger(logger?: TokenAnomalyLogger): void {
  activeLogger = logger ?? defaultLogger;
}

/**
 * Parcourt un objet selon une clé pointée. Renvoie `undefined` si un segment est absent ou si
 * le chemin traverse une valeur non-objet.
 */
function lookup(root: unknown, key: string): unknown {
  const segments = key.split('.');
  let current: unknown = root;
  for (const segment of segments) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    // On ne descend que dans une propriété **propre** (own enumerable) : ignorer la chaîne de
    // prototypes évite que des clés héritées (« toString », « constructor », « valueOf »…) soient
    // prises pour des tokens présents. Une clé absente résout ainsi vers le repli + journalisation.
    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
    if (current === undefined) {
      return undefined;
    }
  }
  return current;
}

/**
 * Résout une clé de Design_Token, avec repli par défaut et journalisation si absente.
 *
 * @param key Clé en notation pointée dans la source de tokens (ex. « color.accent »).
 * @param fallback Valeur de repli renvoyée — et type de retour — si la clé est absente.
 * @returns La valeur du token si présente, sinon `fallback`. Ne lève jamais.
 *
 * Requirements: 18.3
 */
export function resolveToken<T>(key: string, fallback: T): T {
  const value = lookup(tokens, key);
  if (value === undefined) {
    activeLogger(
      `[Design_Tokens] Clé absente « ${key} » : application du token de repli par défaut.`,
    );
    return fallback;
  }
  return value as T;
}
