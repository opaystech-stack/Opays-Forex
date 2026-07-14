import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser, Role } from '../common/auth/roles.enum';
import { UserStoreAccessEntity } from './user-store-access.entity';

/**
 * Métadonnée du décorateur `@StoreId()` — indique que la route est cloisonnée
 * par boutique et exige un `storeId` valide + rattachement utilisateur.
 */
export const STORE_ID_KEY = 'storeIdParam';

/**
 * Décorateur `@StoreId()` — marque une route comme cloisonnée par boutique.
 *
 * Le `StoreScopeGuard` vérifie que :
 *  1. l'utilisateur authentifié a accès à la boutique demandée (via `user_store_access` ou fallback global) ;
 *  2. le `storeId` fourni (header `x-store-id` ou paramètre) appartient au tenant.
 */
export const StoreId = () => (target: object, propertyKey: string, descriptor: PropertyDescriptor) => {
  Reflect.defineMetadata(STORE_ID_KEY, true, target, propertyKey);
};

/**
 * `StoreScopeGuard` — garde de cloisonnement multi-boutique (Phase 3).
 *
 * Exécuté APRÈS JwtAuthGuard + RolesGuard + FeatureGuard.
 * Si la route n'a pas `@StoreId()`, laisse passer (pas de cloisonnement store).
 * Si la route a `@StoreId()`, vérifie le rattachement utilisateur → store.
 */
@Injectable()
export class StoreScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(UserStoreAccessEntity)
    private readonly accessRepo: Repository<UserStoreAccessEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiresStoreId = this.reflector.getAllAndOverride<boolean>(
      STORE_ID_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiresStoreId) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user?.tenantId) {
      throw new ForbiddenException('Authentification requise pour accéder à cette boutique');
    }

    // Le storeId peut venir d'un header ou d'un paramètre de route.
    const storeId =
      (request.headers as Record<string, string>)['x-store-id'] ??
      request.params?.storeId ??
      request.body?.storeId;

    if (!storeId) {
      throw new ForbiddenException('Aucune boutique active sélectionnée (header x-store-id requis)');
    }

    // Les rôles globaux PROPRIETAIRE et SUPER_ADMIN contournent le rattachement.
    if (user.role === Role.PROPRIETAIRE || user.role === Role.SUPER_ADMIN) {
      return true;
    }

    // Vérifier le rattachement utilisateur → store.
    const access = await this.accessRepo.findOne({
      where: { userId: user.sub, storeId, tenantId: user.tenantId },
    });

    if (!access) {
      throw new ForbiddenException(
        `Vous n'avez pas accès à la boutique ${storeId}`,
      );
    }

    // Injecter le rôle effectif par boutique dans la requête pour usage ultérieur.
    request.storeRole = access.role;
    request.storeId = storeId;

    return true;
  }
}