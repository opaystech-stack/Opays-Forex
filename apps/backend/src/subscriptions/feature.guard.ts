import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../common/auth/roles.enum';
import { FeatureKey, FEATURE_LABELS } from './domain/feature';
import { planIncludesFeature } from './domain/plan';
import { REQUIRES_FEATURE_KEY } from './feature.decorator';
import { SubscriptionsService } from './subscriptions.service';

/**
 * Garde globale de licence : applique `@RequiresFeature(...)`.
 *
 * Exécutée APRÈS JwtAuthGuard (req.user disponible) et RolesGuard. Sans métadonnée
 * `@RequiresFeature`, aucune vérification (et aucun accès BDD).
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<FeatureKey | undefined>(
      REQUIRES_FEATURE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!feature) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user?.tenantId) {
      throw new ForbiddenException('Authentification requise pour cette fonctionnalité');
    }

    const { plan, suspended } = await this.subscriptions.resolve(user.tenantId);
    if (suspended) {
      throw new ForbiddenException(
        'Compte suspendu. Contactez le support OpaysBiz pour réactiver votre abonnement.',
      );
    }
    if (!planIncludesFeature(plan, feature)) {
      throw new ForbiddenException(
        `Fonctionnalité « ${FEATURE_LABELS[feature]} » non incluse dans le plan ${plan.name}. ` +
          'Passez à un plan supérieur pour y accéder.',
      );
    }
    return true;
  }
}
