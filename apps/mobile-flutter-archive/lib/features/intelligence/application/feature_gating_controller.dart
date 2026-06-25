import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../subscription/data/subscription_repository.dart';
import '../../subscription/domain/subscription.dart';
import '../domain/subscription_view.dart';

/// Clé de fonctionnalité du RAG vectoriel (catalogue de gating de la couche
/// intelligence, miroir du Backend — cf. tâche 1.3).
const String kFeatureRagVectoriel = 'rag_vectoriel';

/// Clé de fonctionnalité de l'assistant IA (déjà présente dans le catalogue
/// `mobile-merchant-suite`, réutilisée pour le RAG structuré).
const String kFeatureAiAssistant = 'ai_assistant';

/// Catalogue par défaut des clés de fonctionnalité considérées par le gating de
/// la couche intelligence.
///
/// Union des clés livrées par `mobile-merchant-suite` ([kAllFeatureKeys]) et de
/// la clé spécifique à l'intelligence ([kFeatureRagVectoriel]). L'ordre
/// d'insertion (merchant-suite puis intelligence) est préservé pour un affichage
/// stable côté UI (tâche 9.5).
final Set<String> kGatingFeatureKeys = <String>{
  ...kAllFeatureKeys,
  kFeatureRagVectoriel,
};

/// Dépôt d'abonnement réutilisé pour lire `GET /subscription`.
///
/// Réutilise la couche **data** de `mobile-merchant-suite`
/// ([SubscriptionRepository]) et le client HTTP partagé ([apiClientProvider]) :
/// aucune logique de session n'est dupliquée. Le dépôt est offline-first (repli
/// déterministe local en l'absence de réseau), donc `current()` ne lève jamais.
final featureGatingRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref.watch(apiClientProvider)),
);

/// Contrôleur de gating des fonctionnalités (couche `application`, Riverpod).
///
/// Responsabilité unique : lire l'Abonnement courant via `GET /subscription` et
/// **dériver** la vue de gating [SubscriptionView] — l'ensemble des
/// fonctionnalités verrouillées (R8.7, R9.3).
///
/// Règle de dérivation (R9.3) : une fonctionnalité est **verrouillée si et
/// seulement si** elle n'est pas incluse dans le plan courant. L'App_Mobile
/// détermine ainsi l'affichage verrouillé/déverrouillé exclusivement à partir de
/// l'abonnement retourné par le Backend, jamais d'un état local arbitraire.
///
/// La dérivation ([deriveView] / [deriveFromFeatures]) est **pure** : sans I/O,
/// déterministe, donc testable indépendamment du réseau (Property 11). L'état
/// exposé à la `presentation` (tâche 9.5) est un `AsyncValue<SubscriptionView>`
/// (chargement, données, erreur), permettant d'afficher les fonctions
/// verrouillées et l'invite de mise à niveau.
class FeatureGatingController extends AsyncNotifier<SubscriptionView> {
  @override
  Future<SubscriptionView> build() async {
    final overview = await ref.watch(featureGatingRepositoryProvider).current();
    return deriveView(overview);
  }

  /// Recharge l'Abonnement et recalcule la vue de gating (après un changement de
  /// plan, par exemple). Conserve la valeur précédente pendant le chargement.
  Future<void> refresh() async {
    state = const AsyncValue<SubscriptionView>.loading().copyWithPrevious(state);
    state = await AsyncValue.guard(() async {
      final overview =
          await ref.read(featureGatingRepositoryProvider).current();
      return deriveView(overview);
    });
  }

  /// Dérive la vue de gating depuis un aperçu d'abonnement ([SubscriptionView]).
  ///
  /// Fonction **pure** : `plan` provient du code de plan courant et l'ensemble
  /// des fonctionnalités incluses provient de `overview.plan.features`. Le
  /// [featureCatalog] borne l'univers des clés évaluées (par défaut
  /// [kGatingFeatureKeys]).
  static SubscriptionView deriveView(
    SubscriptionOverview overview, {
    Iterable<String> featureCatalog = const <String>[],
  }) {
    final catalog = featureCatalog.isEmpty ? kGatingFeatureKeys : featureCatalog;
    return deriveFromFeatures(
      plan: overview.planCode,
      includedFeatures: overview.plan.features.toSet(),
      featureCatalog: catalog,
    );
  }

  /// Cœur **pur** de la dérivation, totalement découplé du réseau et des modèles
  /// de transport : pour chaque clé du [featureCatalog], la fonctionnalité est
  /// verrouillée **si et seulement si** elle n'appartient pas à
  /// [includedFeatures] (les fonctionnalités du plan courant) — R9.3.
  ///
  /// Garanties (Property 11) :
  /// - `lockedFeatures ⊆ featureCatalog` ;
  /// - `lockedFeatures ∩ includedFeatures` ne contient aucune clé du catalogue ;
  /// - pour toute clé `f` du catalogue : `isLocked(f) == !includedFeatures.contains(f)`.
  static SubscriptionView deriveFromFeatures({
    required String plan,
    required Set<String> includedFeatures,
    Iterable<String> featureCatalog = const <String>[],
  }) {
    final catalog = featureCatalog.isEmpty ? kGatingFeatureKeys : featureCatalog;
    final locked = <String>{
      for (final feature in catalog)
        if (!includedFeatures.contains(feature)) feature,
    };
    return SubscriptionView(plan: plan, lockedFeatures: locked);
  }
}

/// Provider du contrôleur de gating exposant l'état [SubscriptionView] dérivé de
/// `GET /subscription`. Observé par la `presentation` (tâche 9.5).
final featureGatingControllerProvider =
    AsyncNotifierProvider<FeatureGatingController, SubscriptionView>(
  FeatureGatingController.new,
);
