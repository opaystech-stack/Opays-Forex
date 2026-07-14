import { CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';

/** En-tête porteur de la clé API OIP (ADR-012 §5). */
export const OIP_API_KEY_HEADER = 'x-oip-api-key';

/**
 * Garde d'authentification OIP (ADR-012 §5).
 *
 * OIP agit comme acteur SYSTÈME (non un utilisateur JWT). La route du manifeste est
 * marquée `@Public()` pour contourner `JwtAuthGuard` ; ce garde impose ensuite la clé
 * `OIP_API_KEY` via l'en-tête `x-oip-api-key`. En production, la clé DOIT être définie
 * (sinon 401 systématique). En dev/test (NODE_ENV != production), une clé de secours
 * `dev-oip-api-key` permet le fonctionnement hors-ligne tant que `OIP_API_KEY` n'est pas
 * configuré — à ne jamais utiliser en production.
 */
export class OipApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers?: Record<string, string> }>();
    const provided = request.headers?.[OIP_API_KEY_HEADER];
    const configured = process.env.OIP_API_KEY;

    if (!configured && process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException('OIP_API_KEY non configurée côté serveur');
    }

    const expected = configured ?? 'dev-oip-api-key';
    if (!provided || provided !== expected) {
      throw new UnauthorizedException('Clé API OIP manquante ou invalide');
    }
    return true;
  }
}
