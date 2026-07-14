import { SetMetadata } from '@nestjs/common';
import { FeatureKey } from './domain/feature';

/** Restreint une route à un plan incluant la fonctionnalité indiquée (cf. FeatureGuard). */
export const REQUIRES_FEATURE_KEY = 'requiresFeature';

/**
 * `@RequiresFeature(...)` — accepte une ou plusieurs feature keys (AND logique).
 * Compatible avec usage sur méthode ET sur classe.
 * Sur une méthode, empile les features (plusieurs décorateurs possibles).
 */
export const RequiresFeature = (...features: FeatureKey[]): MethodDecorator & ClassDecorator => {
  return (target: object, propertyKey?: string | symbol, descriptor?: TypedPropertyDescriptor<any>) => {
    if (propertyKey !== undefined && descriptor !== undefined && descriptor.value) {
      // Usage sur méthode : empile les features sur descriptor.value (la fonction).
      const existing = Reflect.getMetadata(REQUIRES_FEATURE_KEY, descriptor.value) as FeatureKey[] | undefined;
      const merged = [...(existing ?? []), ...features];
      Reflect.defineMetadata(REQUIRES_FEATURE_KEY, merged, descriptor.value);
    } else {
      // Usage sur classe.
      SetMetadata(REQUIRES_FEATURE_KEY, features)(target as new (...args: any[]) => any);
    }
  };
};