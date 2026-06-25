import 'subscription.dart';

/// État de verrouillage d'une fonctionnalité selon le plan d'abonnement courant.
///
/// Résultat immuable produit par [PremiumGate]. Une fonctionnalité verrouillée
/// (`Fonction_Premium`) reste **toujours tactile** : l'UI l'affiche grisée avec
/// un cadenas (R8.3) et son effleurement déclenche l'invite de mise à niveau
/// (R8.4).
class PremiumFeatureStatus {
  const PremiumFeatureStatus({
    required this.featureKey,
    required this.locked,
  });

  /// Clé de la fonctionnalité évaluée (voir [kAllFeatureKeys]).
  final String featureKey;

  /// `true` ssi la fonctionnalité n'est pas incluse dans le plan courant.
  final bool locked;

  /// `true` ssi la fonctionnalité est incluse dans le plan courant.
  bool get unlocked => !locked;

  /// Une fonctionnalité reste toujours tactile, verrouillée ou non (R8.3).
  ///
  /// L'effleurement d'une fonctionnalité verrouillée sert à déclencher l'invite
  /// de mise à niveau ; une fonctionnalité débloquée ouvre la fonctionnalité.
  bool get tappable => true;

  /// `true` ssi l'effleurement doit déclencher l'invite de mise à niveau (R8.4).
  ///
  /// C'est le cas exactement lorsque la fonctionnalité est verrouillée.
  bool get triggersUpgradePrompt => locked;

  @override
  bool operator ==(Object other) =>
      other is PremiumFeatureStatus &&
      other.featureKey == featureKey &&
      other.locked == locked;

  @override
  int get hashCode => Object.hash(featureKey, locked);

  @override
  String toString() =>
      'PremiumFeatureStatus(featureKey: $featureKey, locked: $locked)';
}

/// PremiumGate — logique de verrouillage des `Fonction_Premium` (domain pur).
///
/// Détermine si une fonctionnalité est verrouillée selon le plan d'abonnement
/// courant. Fonction **totale et déterministe**, sans I/O, réseau, BDD, ni
/// widget : la règle est identique pour le backend (source de vérité) et le
/// repli offline.
///
/// Règle (R8.3) : *une fonctionnalité est verrouillée si et seulement si elle
/// n'est pas incluse dans le plan courant*. Une fonctionnalité verrouillée
/// reste tactile et déclenche l'invite de mise à niveau (R8.4).
class PremiumGate {
  const PremiumGate._();

  /// `true` ssi [featureKey] n'est pas incluse dans le [plan] courant (R8.3).
  static bool isLocked(PlanDefinition plan, String featureKey) =>
      !plan.includes(featureKey);

  /// `true` ssi [featureKey] est incluse dans le [plan] courant.
  static bool isUnlocked(PlanDefinition plan, String featureKey) =>
      plan.includes(featureKey);

  /// Évalue l'état de verrouillage de [featureKey] pour le [plan] courant.
  static PremiumFeatureStatus evaluate(PlanDefinition plan, String featureKey) =>
      PremiumFeatureStatus(
        featureKey: featureKey,
        locked: isLocked(plan, featureKey),
      );

  /// Évalue l'état de verrouillage à partir de l'aperçu d'abonnement courant.
  ///
  /// Variante de confort qui s'appuie sur [SubscriptionOverview.plan].
  static PremiumFeatureStatus evaluateFor(
    SubscriptionOverview overview,
    String featureKey,
  ) =>
      evaluate(overview.plan, featureKey);

  /// État de verrouillage de chaque fonctionnalité connue ([keys]) pour le
  /// [plan] courant.
  ///
  /// Par défaut, évalue l'ensemble [kAllFeatureKeys]. L'ordre des clés est
  /// préservé.
  static List<PremiumFeatureStatus> evaluateAll(
    PlanDefinition plan, {
    Iterable<String> keys = kAllFeatureKeys,
  }) =>
      keys
          .map((featureKey) => evaluate(plan, featureKey))
          .toList(growable: false);

  /// Sous-ensemble des [keys] verrouillées (`Fonction_Premium`) pour le [plan].
  static List<String> lockedFeatures(
    PlanDefinition plan, {
    Iterable<String> keys = kAllFeatureKeys,
  }) =>
      keys
          .where((featureKey) => isLocked(plan, featureKey))
          .toList(growable: false);
}
