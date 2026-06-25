import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Vérification de signature HMAC des webhooks WhatsApp entrants (R13.1).
 *
 * Le webhook WhatsApp Cloud API signe le corps BRUT de la requête avec le secret applicatif via
 * HMAC-SHA256, transmis dans l'en-tête `X-Hub-Signature-256` sous la forme `sha256=<hex>`. Cette
 * logique est PURE (aucune dépendance NestJS / I/O) afin d'être testable par property-based testing
 * (Property 16) et d'être appliquée AVANT tout traitement par le contrôleur.
 *
 * Sécurité (steering) :
 *  - Comparaison à temps constant (`timingSafeEqual`) pour éviter les attaques temporelles.
 *  - « Fail-closed » : un secret manquant, une signature absente ou malformée ⇒ rejet.
 *  - Le secret n'est jamais journalisé ni renvoyé.
 */

/** Préfixe d'algorithme attendu dans l'en-tête de signature. */
const SIGNATURE_PREFIX = 'sha256=';

/**
 * Calcule la signature canonique `sha256=<hex>` d'un corps brut pour un secret donné.
 *
 * @param rawBody corps brut exact de la requête (tel que reçu sur le fil).
 * @param secret secret applicatif partagé (jamais journalisé).
 */
export function computeWebhookSignature(rawBody: string, secret: string): string {
  const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `${SIGNATURE_PREFIX}${digest}`;
}

/**
 * Vérifie l'authenticité d'un webhook : la signature fournie correspond-elle au HMAC-SHA256 du
 * corps brut avec le secret ? Retourne `false` (fail-closed) si le secret est vide, l'en-tête
 * absent/mal formé, ou si la comparaison à temps constant échoue.
 *
 * @param rawBody corps brut exact de la requête.
 * @param signatureHeader valeur de l'en-tête `X-Hub-Signature-256` (`sha256=<hex>`).
 * @param secret secret applicatif partagé.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined | null,
  secret: string,
): boolean {
  // Fail-closed : sans secret configuré, aucun webhook n'est authentifiable.
  if (!secret) {
    return false;
  }
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }

  const expected = computeWebhookSignature(rawBody, secret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader, 'utf8');

  // `timingSafeEqual` exige des longueurs identiques : une longueur différente ⇒ rejet immédiat
  // (mais après construction des buffers pour limiter la fuite temporelle sur la branche).
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}
