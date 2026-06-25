import 'package:glados/glados.dart';
import 'package:opaysbiz/features/subscription/domain/premium_gate.dart';
import 'package:opaysbiz/features/subscription/domain/subscription.dart';

/// Univers de fonctionnalités utilisé pour générer plans et fonctions.
///
/// Reprend les `Fonction_Premium` connues ([kAllFeatureKeys]) et ajoute des
/// clés « inconnues » qui ne figurent dans aucun plan, afin que le générateur
/// produise aussi bien des cas verrouillés que débloqués.
const List<String> _featureUniverse = [
  ...kAllFeatureKeys,
  'unknown_feature_a',
  'unknown_feature_b',
];

extension _PremiumGateAny on Any {
  /// Une clé de fonctionnalité piochée dans [_featureUniverse].
  Generator<String> get featureKey => choose(_featureUniverse);

  /// Un plan d'abonnement arbitraire dont l'ensemble des fonctionnalités est un
  /// sous-ensemble quelconque de [_featureUniverse] (doublons tolérés).
  Generator<PlanDefinition> get planDefinition =>
      list(featureKey).map(
        (features) => PlanDefinition(
          code: 'GEN',
          name: 'Plan généré',
          priceMonthlyMinor: 0,
          currency: 'USD',
          features: features,
          maxStores: 1,
          maxUsers: 1,
          maxApiKeys: 0,
        ),
      );
}

void main() {
  // Feature: mobile-merchant-suite, Property 13
  //
  // Property 13 — Verrouillage des Fonctions_Premium selon le plan.
  // Pour tout couple (plan d'Abonnement, fonction), le PremiumGate marque la
  // fonction comme verrouillée si et seulement si elle n'est pas incluse dans
  // le plan courant ; une fonction verrouillée reste tactile (déclenche
  // l'invite de mise à niveau).
  //
  // Validates: Requirements 8.3
  Glados2<PlanDefinition, String>(
    any.planDefinition,
    any.featureKey,
  ).test('Feature: mobile-merchant-suite, Property 13', (plan, featureKey) {
    final status = PremiumGate.evaluate(plan, featureKey);
    final featureNotInPlan = !plan.features.contains(featureKey);

    // verrouillée ssi non incluse dans le plan courant
    expect(status.locked, featureNotInPlan);

    // une fonction verrouillée reste tactile et déclenche l'invite
    if (status.locked) {
      expect(status.tappable, isTrue);
      expect(status.triggersUpgradePrompt, isTrue);
    }
  });
}
