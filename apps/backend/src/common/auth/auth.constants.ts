/**
 * Secrets et durées de vie des jetons.
 *
 * En production (NODE_ENV=production), les secrets JWT DOIVENT être fournis via
 * l'environnement. L'application refuse de démarrer si ce n'est pas le cas.
 *
 * En développement/test, si les variables ne sont pas définies, des secrets
 * déterministes mais clairement non sécurisés sont utilisés. Ces valeurs ne
 * doivent JAMAIS être utilisées hors dev/test.
 */

function requireOrDevSecret(name: string, devSecret: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `Variable d'environnement ${name} requise en production. Veuillez fournir un secret fort (≥ 32 octets).`,
    );
  }
  return devSecret;
}

export const ACCESS_SECRET = requireOrDevSecret(
  'JWT_ACCESS_SECRET',
  'dev-access-secret-change-me-at-least-32-chars',
);
export const REFRESH_SECRET = requireOrDevSecret(
  'JWT_REFRESH_SECRET',
  'dev-refresh-secret-change-me-at-least-32-chars',
);
export const ACCESS_TTL = process.env.JWT_ACCESS_TTL ?? '15m';
export const REFRESH_TTL = process.env.JWT_REFRESH_TTL ?? '30d';
