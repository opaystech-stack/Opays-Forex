/// Câblage applicatif du `Tableau_Bord_Adaptatif` (couche `application`).
///
/// Tâche 10.3 — **Intégration du Feature_Gating au dashboard** (R10.4, R10.5).
///
/// Ce module branche le `FeatureGatingController` **existant** (couche
/// intelligence, lit `GET /subscription` — tâche 7.8 d'`intelligent-stock-rag-ocr`)
/// sur le `DashboardComposer` (domain pur, tâche 10.1) afin de produire un
/// [DashboardLayout] **vivant** :
///  - le Role courant provient de [currentRoleProvider] (RBAC) ;
///  - la Boutique_Active provient de [tenantScopeProvider] (cloisonnement) ;
///  - l'Abonnement courant provient de [featureGatingControllerProvider]
///    (`SubscriptionView` dérivée de `GET /subscription`).
///
/// **Aucune logique de gating n'est dupliquée** : le verrouillage est décidé par
/// `SubscriptionView.isLocked`, exactement comme côté Backend (`FeatureGuard`,
/// tâche 8.3), garantissant la cohérence App_Mobile ↔ Backend (R10.4). Les
/// fonctions hors plan sont **conservées mais marquées `locked`** par le
/// `DashboardComposer`, ce qui permet à la présentation (tâche 10.5) d'afficher
/// l'invite de mise à niveau (R10.5).
///
/// Le résultat est un `AsyncValue<DashboardLayout>` :
///  - `loading` pendant la lecture initiale de l'Abonnement ;
///  - `data` une fois la `SubscriptionView` disponible ;
///  - `error` propagé tel quel (le dépôt d'abonnement étant offline-first, ce
///    cas est rare ; la présentation peut alors composer un layout sans
///    verrouillage par défaut).
///
/// Tant qu'aucune session n'a résolu de Role ([currentRoleProvider] vaut `null`),
/// le layout est **vide** : aucune fonction sensible n'est exposée (cohérent avec
/// la sémantique de `currentRoleProvider`).
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart' show currentRoleProvider;
import '../../admin/stores/application/store_selector_controller.dart'
    show tenantScopeProvider;
import '../../intelligence/application/feature_gating_controller.dart'
    show featureGatingControllerProvider;
import '../domain/dashboard_composer.dart';
import '../domain/dashboard_layout.dart';

/// Compositeur de tableau de bord partagé (domain pur, sans état).
final dashboardComposerProvider = Provider<DashboardComposer>(
  (ref) => const DashboardComposer(),
);

/// Layout du `Tableau_Bord_Adaptatif` courant, **gaté par l'Abonnement**.
///
/// Combine le Role ([currentRoleProvider]), la portée d'isolation
/// ([tenantScopeProvider]) et l'Abonnement vivant
/// ([featureGatingControllerProvider]) via le [DashboardComposer]. Le
/// verrouillage des fonctions hors plan (R10.5) est porté par le champ
/// `DashboardAction.locked`, cohérent avec le gating Backend (R10.4).
///
/// Renvoie un `AsyncValue` qui reflète l'état de chargement de l'Abonnement :
/// l'UI affiche un indicateur non bloquant pendant `loading`, puis le layout
/// composé une fois la `SubscriptionView` disponible.
final dashboardLayoutProvider = Provider<AsyncValue<DashboardLayout>>((ref) {
  final role = ref.watch(currentRoleProvider);
  final scope = ref.watch(tenantScopeProvider);
  final asyncSubscription = ref.watch(featureGatingControllerProvider);
  final composer = ref.watch(dashboardComposerProvider);

  return asyncSubscription.whenData((subscription) {
    // Sans Role résolu, aucune fonction n'est exposée (sécurité par défaut).
    if (role == null) {
      return const DashboardLayout(
        primaryActions: <DashboardAction>[],
        plusMenu: <DashboardAction>[],
      );
    }
    return composer.compose(
      role: role,
      scope: scope,
      subscription: subscription,
    );
  });
});
