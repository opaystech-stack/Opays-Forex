/**
 * Résolution du Magasin_Actif au démarrage de l'App_Mobile (présentation, pure).
 *
 * Au démarrage, la coquille décide quel Magasin_Actif appliquer à partir des
 * magasins accessibles selon le RBAC et du dernier Magasin_Actif mémorisé :
 *  - **restaurer** le dernier Magasin_Actif s'il reste accessible (Req. 3.6) ;
 *  - **basculer** sur le premier magasin disponible s'il n'est plus accessible
 *    (Req. 3.9) ;
 *  - **rediriger** vers l'onboarding de création de magasin si aucun n'est
 *    accessible (Req. 3.10).
 *
 * Fonction **pure** : la lecture/écriture du Magasin_Actif et la navigation
 * relèvent de la couche data (`ActiveStoreService`) et d'Expo Router, branchées
 * dans `app/accueil.tsx` (Req. 3.3, 17.1).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 3.6, 3.9, 3.10
 */

/** Décision de démarrage du Magasin_Actif. */
export type ActiveStoreStartup =
  | { readonly kind: 'restore'; readonly storeId: string }
  | { readonly kind: 'fallback'; readonly storeId: string }
  | { readonly kind: 'onboarding' };

/**
 * Décide le Magasin_Actif de démarrage (Req. 3.6, 3.9, 3.10).
 *
 * @param accessibleStoreIds magasins du tenant accessibles selon le RBAC, dans
 * l'ordre de disponibilité (le premier sert de repli — Req. 3.9).
 * @param lastActiveStoreId dernier Magasin_Actif mémorisé, ou `null` si aucun.
 */
export function resolveActiveStoreStartup(
  accessibleStoreIds: readonly string[],
  lastActiveStoreId: string | null,
): ActiveStoreStartup {
  if (accessibleStoreIds.length === 0) {
    // Aucun magasin accessible ⇒ onboarding de création (Req. 3.10).
    return { kind: 'onboarding' };
  }
  if (
    lastActiveStoreId !== null &&
    accessibleStoreIds.includes(lastActiveStoreId)
  ) {
    // Dernier Magasin_Actif encore accessible ⇒ restauration (Req. 3.6).
    return { kind: 'restore', storeId: lastActiveStoreId };
  }
  // Plus accessible ⇒ bascule sur le premier magasin disponible (Req. 3.9).
  return { kind: 'fallback', storeId: accessibleStoreIds[0] as string };
}
