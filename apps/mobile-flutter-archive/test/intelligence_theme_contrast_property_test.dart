import 'package:flutter/material.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';

/// Feature: intelligent-stock-rag-ocr, Property 24
///
/// **Property 24: Contraste suffisant du thème.** Pour toute paire (couleur de
/// texte, couleur de fond) utilisée par la charte `VoiceFirstColors` sur les
/// écrans d'import documentaire, de requête IA et de révision OCR de la couche
/// intelligence, le ratio de contraste WCAG 2.x calculé est ≥ 4.5:1 (seuil AA
/// pour le texte normal, Requirement 17.4).
///
/// Cible sous test : l'utilitaire **pur** [wcagContrastRatio] (déjà fourni par
/// `mobile-voice-first-ui`, jamais réimplémenté) appliqué aux couples réels de
/// la palette [VoiceFirstColors]. Aucun réseau, aucun rendu, aucune
/// persistance : la propriété est vérifiée sur des données pures.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`). Le
/// générateur balaie l'**ensemble fini** des couples (premier plan, arrière-plan)
/// que les écrans de la couche intelligence emploient pour poser du texte ou des
/// glyphes lisibles. Si une paire de la charte ne satisfaisait pas 4.5:1 pour du
/// texte normal, le test échouerait en la nommant explicitement plutôt qu'en
/// affaiblissant l'assertion.
///
/// Validates: Requirements 17.4

/// Couple (texte/glyphe, fond) effectivement utilisé par les surfaces de la
/// couche intelligence, avec un libellé lisible pour le diagnostic d'échec.
class _ContrastPair {
  const _ContrastPair(this.label, this.foreground, this.background);

  final String label;
  final Color foreground;
  final Color background;

  @override
  String toString() => label;
}

/// Couples texte/fond réels des écrans d'import documentaire, de requête IA et
/// de révision OCR. Les fonds sont les surfaces teal de la charte
/// ([DesignTokens.voicePrimary] pour le scaffold, [DesignTokens.voiceSurface]
/// pour les cartes/bottom-sheets, [DesignTokens.voiceAccent] pour le
/// Bouton_Micro et les aplats actifs). Les premiers plans sont les couleurs de
/// texte/glyphe associées de la charte.
const List<_ContrastPair> _intelligenceTextPairs = <_ContrastPair>[
  // Texte principal blanc sur fonds teal foncés (titres, valeurs, libellés).
  _ContrastPair(
    'onPrimary sur primary (scaffold import/requête/révision)',
    DesignTokens.onVoicePrimary,
    DesignTokens.voicePrimary,
  ),
  _ContrastPair(
    'onPrimary sur surface (cartes article extrait / réponse IA)',
    DesignTokens.onVoicePrimary,
    DesignTokens.voiceSurface,
  ),
  // Texte secondaire (aides, sous-titres, méta) sur fonds teal foncés.
  _ContrastPair(
    'onPrimaryMuted sur primary (texte secondaire écran requête IA)',
    DesignTokens.onVoicePrimaryMuted,
    DesignTokens.voicePrimary,
  ),
  _ContrastPair(
    'onPrimaryMuted sur surface (méta carte révision OCR)',
    DesignTokens.onVoicePrimaryMuted,
    DesignTokens.voiceSurface,
  ),
  // Glyphe/texte posé sur l'aplat accent (Bouton_Micro, état actif).
  _ContrastPair(
    'onAccent sur accent (libellé/icône du Bouton_Micro)',
    DesignTokens.onVoiceAccent,
    DesignTokens.voiceAccent,
  ),
];

extension _ContrastAny on Any {
  /// Un couple texte/fond arbitraire parmi ceux réellement employés par la
  /// couche intelligence.
  Generator<_ContrastPair> get intelligenceContrastPair =>
      choose(_intelligenceTextPairs);
}

void main() {
  // Feature: intelligent-stock-rag-ocr, Property 24
  //
  // Property 24 — Contraste suffisant du thème.
  // Pour tout couple (couleur de texte, couleur de fond) de la charte
  // VoiceFirstColors utilisé par les écrans d'import documentaire, de requête
  // IA et de révision OCR, le ratio de contraste WCAG calculé est ≥ 4.5:1.
  //
  // Validates: Requirements 17.4
  Glados<_ContrastPair>(
    any.intelligenceContrastPair,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test('Feature: intelligent-stock-rag-ocr, Property 24', (pair) {
    final ratio = wcagContrastRatio(pair.foreground, pair.background);

    // Cœur de la propriété : le contraste atteint au moins le seuil AA (4.5:1).
    expect(
      ratio,
      greaterThanOrEqualTo(VoiceFirstTheme.minContrastRatio),
      reason: 'Contraste insuffisant pour « $pair » : '
          '${ratio.toStringAsFixed(2)}:1 < '
          '${VoiceFirstTheme.minContrastRatio}:1',
    );

    // Cohérence avec le helper de décision de la charte.
    expect(
      VoiceFirstTheme.meetsContrastAA(pair.foreground, pair.background),
      isTrue,
      reason: 'meetsContrastAA doit confirmer le seuil AA pour « $pair »',
    );

    // Le ratio WCAG reste dans l'intervalle valide [1.0, 21.0].
    expect(ratio, greaterThanOrEqualTo(1.0));
    expect(ratio, lessThanOrEqualTo(21.0));
  });
}
