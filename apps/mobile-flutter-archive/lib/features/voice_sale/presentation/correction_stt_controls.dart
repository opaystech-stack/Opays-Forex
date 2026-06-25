import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../application/voice_first_controller.dart';
import '../domain/phonetic_suggester.dart';

/// CorrectionSttRedictateButton — bouton **compact** de redictée d'un seul
/// champ (Correction_STT, R19.4), conçu pour s'insérer en fin de ligne d'un
/// champ du récapitulatif sans alourdir la `Carte_Confirmation`.
///
/// Cible_Tactile de 48×48 dp ([VoiceFirstDimensions.minTouchTargetDp], R19.6).
/// Déclenche [VoiceFirstController.correctField] : la Popup_Confirmation reste
/// ouverte et seule la valeur de ce champ sera remplacée à la finalisation
/// (R19.4) ; aucune persistance (confirmation explicite exigée ensuite, R19.7).
class CorrectionSttRedictateButton extends ConsumerWidget {
  /// Construit le bouton de redictée pour [fieldKey].
  const CorrectionSttRedictateButton({required this.fieldKey, super.key});

  /// Clé canonique du champ corrigé (`productName`, `quantity`,
  /// `unitPriceMinor`).
  final String fieldKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.read(voiceFirstControllerProvider.notifier);
    return SizedBox(
      key: Key('redictate_$fieldKey'),
      width: VoiceFirstDimensions.minTouchTargetDp,
      height: VoiceFirstDimensions.minTouchTargetDp,
      child: IconButton(
        onPressed: () => controller.correctField(fieldKey),
        tooltip: 'Redicter ce champ',
        color: DesignTokens.onVoicePrimary,
        icon: const Icon(Icons.mic_none_rounded, size: 22),
      ),
    );
  }
}

/// CorrectionSttSuggestions — bande de [SuggestionProche] phonétiques/floues
/// pour un champ (Correction_STT, R19.2/R19.3).
///
/// Rendue **uniquement** lorsque des suggestions existent (sinon
/// [SizedBox.shrink] : aucune empreinte visuelle ni verticale). Chaque
/// suggestion est un **bouton à toucher unique** de Cible_Tactile ≥ 48 dp
/// (R19.6) ; le toucher remplace la valeur du champ et met à jour le
/// récapitulatif (R19.5), sans persister (R19.7).
class CorrectionSttSuggestions extends ConsumerWidget {
  /// Construit la bande de suggestions pour [fieldKey].
  const CorrectionSttSuggestions({required this.fieldKey, super.key});

  /// Clé canonique du champ corrigé.
  final String fieldKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.read(voiceFirstControllerProvider.notifier);
    // Réagit aux changements de brouillon pour rafraîchir les suggestions.
    ref.watch(voiceFirstControllerProvider);
    final suggestions = controller.suggestionsFor(fieldKey);
    if (suggestions.isEmpty) {
      return SizedBox.shrink(key: Key('correction_stt_empty_$fieldKey'));
    }

    return Padding(
      key: Key('correction_stt_$fieldKey'),
      padding: const EdgeInsets.only(bottom: 8),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final suggestion in suggestions)
            _SuggestionButton(
              fieldKey: fieldKey,
              suggestion: suggestion,
              onTap: () => controller.applySuggestion(fieldKey, suggestion),
            ),
        ],
      ),
    );
  }
}

/// Bouton de [SuggestionProche] — cible tactile ≥ 48 dp (R19.6), à toucher
/// unique pour remplacer la valeur du champ (R19.5).
class _SuggestionButton extends StatelessWidget {
  const _SuggestionButton({
    required this.fieldKey,
    required this.suggestion,
    required this.onTap,
  });

  final String fieldKey;
  final SuggestionProche suggestion;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(
        minHeight: VoiceFirstDimensions.minTouchTargetDp,
        minWidth: VoiceFirstDimensions.minTouchTargetDp,
      ),
      child: FilledButton.tonal(
        key: Key('suggestion_${fieldKey}_${suggestion.value}'),
        onPressed: onTap,
        style: FilledButton.styleFrom(
          backgroundColor: DesignTokens.voiceAccent.withValues(alpha: 0.22),
          foregroundColor: DesignTokens.onVoicePrimary,
          minimumSize: const Size(
            VoiceFirstDimensions.minTouchTargetDp,
            VoiceFirstDimensions.minTouchTargetDp,
          ),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(DesignTokens.radiusSm),
          ),
        ),
        child: Text(
          suggestion.label,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }
}
