/**
 * Secrets et durées de vie des jetons.
 * Valeurs par défaut UNIQUEMENT pour le développement/les tests — en production, fournir
 * impérativement JWT_ACCESS_SECRET et JWT_REFRESH_SECRET via l'environnement.
 */
export const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me';
export const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-change-me';
export const ACCESS_TTL = process.env.JWT_ACCESS_TTL ?? '15m';
export const REFRESH_TTL = process.env.JWT_REFRESH_TTL ?? '30d';
