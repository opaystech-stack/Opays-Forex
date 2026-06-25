import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../../subscription/domain/subscription.dart' show kFeatureLabels;
import '../application/feature_gating_controller.dart';
import '../domain/subscription_view.dart';

/// Libellé français par défaut d'une fonction verrouillée.
const String kLockedFeatureTitle = 'Fonction verrouillée';

/// Invite de mise à niveau (R8.7), en français.
const String kUpgradePromptMessage =
    "Cette fonctionnalité n'est pas incluse dans votre forfait actuel.";

/// Libellé du bouton de mise à niveau (R8.7).
const String kUpgradeButtonLabel = 'Mettre à niveau';

/// Libellé court du badge « verrouillé ».
const String kLockedBadgeLabel = 'Verrouillé';

/// Résout un libellé français lisible pour une clé de fonctionnalité.
///
/// Réutilise le catalogue [kFeatureLabels] de `mobile-merchant-suite` et ajoute
/// les libellés propres à la couche intelligence (RAG vectoriel). À défaut, la
/// clé brute est renvoyée (jamais de crash, jamais de chaîne vide).
String featureLabelFor(String featureKey) {
  if (featureKey == kFeatureRagVectoriel) return 'RAG vectoriel';
  final label = kFeatureLabels[featureKey];
  if (label != null && label.isNotEmpty) return label;
  return featureKey;
}

/// LockedBadge — petit badge « verrouillé » réutilisable (R8.7).
///
/// Affiche une icône de cadenas et un libellé court sur un aplat teal. Purement
/// décoratif (non interactif) : destiné à surcharger un point d'entrée gardé.
class LockedBadge extends StatelessWidget {
  /// Construit le badge verrouillé.
  const LockedBadge({this.label = kLockedBadgeLabel, super.key});

  /// Libellé affiché à côté du cadenas.
  final String label;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: DesignTokens.voiceAccent,
        borderRadius: BorderRadius.all(Radius.circular(12)),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Icon(
              Icons.lock_outline,
              size: 16,
              color: DesignTokens.onVoiceAccent,
            ),
            const SizedBox(width: 4),
            Text(
              label,
              style: const TextStyle(
                color: DesignTokens.onVoiceAccent,
                fontWeight: FontWeight.w600,
                fontSize: 13,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// UpgradePrompt — invite de mise à niveau autonome (R8.7).
///
/// Carte présentant une fonctionnalité **verrouillée** : badge cadenas, libellé
/// FR de la fonctionnalité, message d'invite et bouton « Mettre à niveau »
/// (cible tactile ≥ 48 dp, R17.2). Réutilisable telle quelle ou via
/// [FeatureGate].
class UpgradePrompt extends StatelessWidget {
  /// Construit l'invite de mise à niveau.
  const UpgradePrompt({
    required this.featureKey,
    this.featureLabel,
    this.onUpgrade,
    super.key,
  });

  /// Clé de la fonctionnalité verrouillée (miroir du catalogue Backend).
  final String featureKey;

  /// Libellé FR explicite ; à défaut, dérivé via [featureLabelFor].
  final String? featureLabel;

  /// Callback déclenché au tap sur « Mettre à niveau ».
  final VoidCallback? onUpgrade;

  @override
  Widget build(BuildContext context) {
    final label = featureLabel ?? featureLabelFor(featureKey);
    return Card(
      color: DesignTokens.voiceSurface,
      margin: const EdgeInsets.all(8),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            const LockedBadge(),
            const SizedBox(height: 12),
            const Text(
              kLockedFeatureTitle,
              style: TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontWeight: FontWeight.bold,
                fontSize: 18,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: 15,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              kUpgradePromptMessage,
              style: TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: 14,
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: DesignTokens.voiceAccent,
                  foregroundColor: DesignTokens.onVoiceAccent,
                  minimumSize: const Size(
                    VoiceFirstDimensions.minTouchTargetDp,
                    VoiceFirstDimensions.minTouchTargetDp,
                  ),
                ),
                onPressed: onUpgrade,
                icon: const Icon(Icons.upgrade),
                label: const Text(
                  kUpgradeButtonLabel,
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// FeatureGate — encapsule un point d'entrée gardé par l'abonnement (R8.7, R9.3).
///
/// Détermine l'état verrouillé/déverrouillé **exclusivement** à partir de
/// l'abonnement dérivé par [featureGatingControllerProvider] (réutilisé,
/// tâche 7.8 — R9.3) :
/// - fonctionnalité **incluse** dans le plan ⇒ affiche [child] tel quel ;
/// - fonctionnalité **hors plan** ⇒ affiche une [UpgradePrompt] (invite de mise
///   à niveau, R8.7).
///
/// Pendant le chargement de l'abonnement, [child] est affiché (non bloquant) ;
/// en cas d'erreur, [child] est également affiché — le Backend reste l'autorité
/// d'application du gating (R9.1), l'UI n'est qu'un masquage.
class FeatureGate extends ConsumerWidget {
  /// Construit la garde de fonctionnalité.
  const FeatureGate({
    required this.featureKey,
    required this.child,
    this.featureLabel,
    this.onUpgrade,
    super.key,
  });

  /// Clé de la fonctionnalité gardée (miroir du catalogue Backend).
  final String featureKey;

  /// Contenu affiché lorsque la fonctionnalité est déverrouillée.
  final Widget child;

  /// Libellé FR explicite de la fonctionnalité (sinon dérivé).
  final String? featureLabel;

  /// Callback déclenché par l'invite de mise à niveau.
  final VoidCallback? onUpgrade;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncView = ref.watch(featureGatingControllerProvider);
    return asyncView.maybeWhen(
      data: (SubscriptionView view) => view.isLocked(featureKey)
          ? UpgradePrompt(
              featureKey: featureKey,
              featureLabel: featureLabel,
              onUpgrade: onUpgrade,
            )
          : child,
      orElse: () => child,
    );
  }
}
