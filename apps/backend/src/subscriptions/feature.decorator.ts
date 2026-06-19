import { SetMetadata } from '@nestjs/common';
import { FeatureKey } from './domain/feature';

/** Restreint une route à un plan incluant la fonctionnalité indiquée (cf. FeatureGuard). */
export const REQUIRES_FEATURE_KEY = 'requiresFeature';
export const RequiresFeature = (feature: FeatureKey) =>
  SetMetadata(REQUIRES_FEATURE_KEY, feature);
