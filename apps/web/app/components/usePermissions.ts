'use client';

import { useEffect, useState } from 'react';
import { api, type SubscriptionDto } from '../../lib/api';
import { useAuth } from './AuthProvider';

export type Role =
  | 'SUPER_ADMIN'
  | 'PROPRIETAIRE'
  | 'GESTIONNAIRE'
  | 'CAISSIER'
  | 'MAGASINIER'
  | 'COMPTABLE'
  | 'COMMERCIAL'
  | 'LOGISTICIEN';

const WRITE_ROLES: Role[] = ['PROPRIETAIRE', 'GESTIONNAIRE'];
const ACCOUNTING_ROLES: Role[] = ['PROPRIETAIRE', 'GESTIONNAIRE', 'COMPTABLE'];

/**
 * Hook de permissions : combine le rôle RBAC (JWT) et les fonctionnalités du plan
 * (FeatureGuard côté web). Les actions d'écriture sont masquées selon le rôle ; les
 * fonctionnalités payantes sont masquées selon le plan.
 */
export function usePermissions() {
  const { user } = useAuth();
  const [subscription, setSubscription] = useState<SubscriptionDto | null>(null);

  useEffect(() => {
    api
      .getSubscription()
      .then(setSubscription)
      .catch(() => setSubscription(null));
  }, []);

  const role = (user?.role as Role) ?? ('' as Role);
  const features: string[] = subscription?.plan?.features ?? [];

  const canWrite = WRITE_ROLES.includes(role);
  const canManageAccounting = ACCOUNTING_ROLES.includes(role);
  const isComptable = role === 'COMPTABLE';

  const can = (...roles: Role[]) => roles.includes(role);
  const hasFeature = (key: string) => features.includes(key);

  return {
    user,
    role,
    canWrite,
    canManageAccounting,
    isComptable,
    can,
    hasFeature,
    subscription,
    features,
  };
}
