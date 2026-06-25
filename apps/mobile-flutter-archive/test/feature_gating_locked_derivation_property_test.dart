import 'package:glados/glados.dart';
import 'package:opaysbiz/features/intelligence/application/feature_gating_controller.dart';

/// Test basé sur les propriétés — dérivation de l'affichage verrouillé.
///
/// **Feature: intelligent-stock-rag-ocr, Property 11: Dérivation de l'affichage
/// verrouillé depuis l'abonnement.**
///
/// *Pour tout* Abonnement retourné par `GET /subscription` et toute
/// fonctionnalité, l'App_Mobile affiche la fonctionnalité comme **verrouillée si
/// et seulement si** elle n'est pas incluse dans le plan courant.
///
/// Cible sous test : [FeatureGatingController.deriveFromFeatures] (couche
/// `application`), **fonction pure** : aucune I/O, aucun réseau, déterministe.
/// On vérifie ainsi la règle de gating indépendamment de toute dépendance
/// réseau. Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// On croise : (1) un code de plan arbitraire ; (2) un catalogue **non vide** de
/// clés de fonctionnalité (l'univers évalué) ; (3) un ensemble de
/// fonctionnalités incluses dans le plan, pioché dans un pool **plus large** que
/// le catalogue afin d'exercer le cas de fonctionnalités incluses mais hors
/// catalogue (qui ne doivent jamais apparaître comme verrouillées). Les pools
/// partagent des clés communes pour garantir des chevauchements significatifs
/// (cas verrouillé ET déverrouillé observés).
///
/// **Validates: Requirements 8.7, 9.3**

/// Univers des clés de fonctionnalité susceptibles de figurer au catalogue.
const List<String> _catalogPool = <String>[
  'rag_vectoriel',
  'ai_assistant',
  'ai_agents',
  'multi_store',
  'whatsapp',
  'public_api',
  'webhooks',
  'financial_services',
  'advanced_reports',
  'custom_roles',
];

/// Pool des fonctionnalités potentiellement incluses au plan : le catalogue plus
/// quelques clés volontairement absentes du catalogue (incluses mais non
/// évaluées → jamais verrouillées).
const List<String> _includedPool = <String>[
  ..._catalogPool,
  'feature_hors_catalogue_1',
  'feature_hors_catalogue_2',
];

/// Codes de plan arbitraires (miroir des plans Backend Gratuit/Pro/Enterprise
/// et de variantes pour ne rien présumer du libellé exact).
const List<String> _planCodes = <String>[
  'GRATUIT',
  'FREE',
  'PRO',
  'ENTERPRISE',
  'CUSTOM',
];

extension _Property11Any on Any {
  /// Un code de plan arbitraire.
  Generator<String> get planCode => choose(_planCodes);

  /// Un catalogue **non vide** de clés de fonctionnalité (l'univers évalué).
  Generator<List<String>> get catalogFeatures =>
      nonEmptyList(choose(_catalogPool));

  /// Un ensemble (éventuellement vide) de fonctionnalités incluses au plan.
  Generator<List<String>> get includedFeatures => list(choose(_includedPool));
}

void main() {
  // Feature: intelligent-stock-rag-ocr, Property 11
  //
  // Property 11 — Dérivation de l'affichage verrouillé depuis l'abonnement.
  // Pour tout plan et toute fonctionnalité du catalogue évalué, la vue dérivée
  // marque la fonctionnalité comme verrouillée si et seulement si elle n'est
  // pas incluse dans le plan courant (R9.3) — fondement de l'invite de mise à
  // niveau côté UI (R8.7).
  //
  // Validates: Requirements 8.7, 9.3
  Glados3<String, List<String>, List<String>>(
    any.planCode,
    any.catalogFeatures,
    any.includedFeatures,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 11 '
    '(Validates: Requirements 8.7, 9.3)',
    (String plan, List<String> catalogList, List<String> includedList) {
      final catalog = catalogList.toSet();
      final included = includedList.toSet();

      final view = FeatureGatingController.deriveFromFeatures(
        plan: plan,
        includedFeatures: included,
        featureCatalog: catalog,
      );

      // Le code de plan est conservé tel quel (issu de GET /subscription).
      expect(view.plan, plan);

      // Cœur de la propriété : pour chaque clé du catalogue évalué,
      // verrouillée <=> non incluse dans le plan courant.
      for (final feature in catalog) {
        final shouldBeLocked = !included.contains(feature);
        expect(
          view.isLocked(feature),
          shouldBeLocked,
          reason: 'Plan "$plan" — la fonctionnalité "$feature" devrait être '
              '${shouldBeLocked ? "verrouillée" : "déverrouillée"} '
              '(incluse=${included.contains(feature)}).',
        );
        // isUnlocked est l'exact complément d'isLocked.
        expect(view.isUnlocked(feature), !shouldBeLocked);
      }

      // Aucune clé verrouillée n'est hors du catalogue évalué.
      expect(view.lockedFeatures.difference(catalog), isEmpty);

      // Aucune fonctionnalité incluse au plan n'est verrouillée.
      expect(view.lockedFeatures.intersection(included), isEmpty);

      // Réciproque : toute fonctionnalité incluse ET présente au catalogue est
      // déverrouillée (jamais verrouillée à tort).
      for (final feature in included) {
        if (catalog.contains(feature)) {
          expect(
            view.isUnlocked(feature),
            isTrue,
            reason: 'La fonctionnalité incluse "$feature" ne doit pas être '
                'verrouillée pour le plan "$plan".',
          );
        }
      }
    },
  );
}
