import 'package:flutter/material.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';

/// Property 12 — Contraste du thème suffisant.
///
/// **Feature: mobile-voice-first-ui, Property 12** :
/// *Pour toute* paire (couleur de texte, couleur de fond) utilisée par le
/// Theme_App voice-first sur l'accueil, la popup et les listes, le ratio de
/// contraste calculé est supérieur ou égal à 4.5:1.
///
/// **Validates: Requirements 7.4**
///
/// Cible sous test : [wcagContrastRatio] (fonction pure) et les couples
/// (texte, fond) déclarés par [VoiceFirstColors] / [VoiceFirstTheme].
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateurs intelligents)
///
/// 1. **Couples réels du thème** — l'ensemble des paires (foreground,
///    background) effectivement posées par les surfaces voice-first est fini
///    et énuméré ([_themeTextOnSurfacePairs]). Le générateur tire un indice
///    dans cet ensemble : chaque itération exerce un couple *réellement* utilisé
///    et vérifie le seuil AA (Requirement 7.4). C'est le cœur de la Property 12.
///
/// 2. **Fonction de ratio pure** — un générateur de couleurs sRGB opaques
///    arbitraires ([_anyColor], chaque canal dans `[0, 255]`) alimente le
///    fuzzing des invariants mathématiques de [wcagContrastRatio] :
///    symétrie et bornes `[1.0, 21.0]`. Ces invariants garantissent que la
///    pièce de calcul réutilisée par les surfaces est correcte pour *toute*
///    paire de couleurs, pas seulement celles du thème.

/// Un couple (texte, fond) réellement rendu par une surface voice-first, avec
/// un libellé lisible servant de `reason` en cas d'échec.
typedef _TextOnSurface = (Color foreground, Color background, String label);

/// Énumération exhaustive des couples « texte sur fond » déclarés par le
/// Theme_App voice-first (Ecran_Accueil, Popup_Confirmation, Liste_Catalogue).
///
///  * Texte primaire/secondaire posé sur les deux fonds teal foncé
///    ([DesignTokens.voicePrimary] et [DesignTokens.voiceSurface]) ;
///  * glyphes/texte posés sur l'aplat [DesignTokens.voiceAccent] (Bouton_Micro,
///    états actifs).
const List<_TextOnSurface> _themeTextOnSurfacePairs = <_TextOnSurface>[
  (DesignTokens.onVoicePrimary, DesignTokens.voicePrimary, 'onPrimary/primary'),
  (DesignTokens.onVoicePrimary, DesignTokens.voiceSurface, 'onPrimary/surface'),
  (
    DesignTokens.onVoicePrimaryMuted,
    DesignTokens.voicePrimary,
    'onPrimaryMuted/primary',
  ),
  (
    DesignTokens.onVoicePrimaryMuted,
    DesignTokens.voiceSurface,
    'onPrimaryMuted/surface',
  ),
  (DesignTokens.onVoiceAccent, DesignTokens.voiceAccent, 'onAccent/accent'),
];

/// Générateur d'une couleur sRGB opaque arbitraire (alpha = 255, chaque canal
/// uniformément réparti sur `[0, 255]`).
final Generator<Color> _anyColor = any.combine3(
  any.intInRange(0, 256),
  any.intInRange(0, 256),
  any.intInRange(0, 256),
  (int r, int g, int b) => Color.fromARGB(255, r, g, b),
);

void main() {
  group('Feature: mobile-voice-first-ui, Property 12', () {
    // -------------------------------------------------------------------------
    // Cœur de la Property 12 : tout couple (texte, fond) réellement utilisé par
    // le thème voice-first satisfait le seuil WCAG AA (≥ 4.5:1) — Requirement
    // 7.4. Le générateur explore l'ensemble fini des couples déclarés.
    // -------------------------------------------------------------------------
    Glados<int>(
      any.intInRange(0, _themeTextOnSurfacePairs.length),
      ExploreConfig(numRuns: 200),
    ).test(
      'tout couple texte/fond du thème atteint le contraste AA ≥ 4.5:1 '
      '(Validates: Requirements 7.4)',
      (int index) {
        final (Color fg, Color bg, String label) =
            _themeTextOnSurfacePairs[index];

        final ratio = wcagContrastRatio(fg, bg);

        expect(
          ratio,
          greaterThanOrEqualTo(VoiceFirstTheme.minContrastRatio),
          reason: 'couple « $label » : contraste $ratio < '
              '${VoiceFirstTheme.minContrastRatio}',
        );
        // Le helper du thème doit concorder avec le ratio calculé.
        expect(
          VoiceFirstTheme.meetsContrastAA(fg, bg),
          isTrue,
          reason: 'meetsContrastAA incohérent pour « $label »',
        );
      },
    );

    // -------------------------------------------------------------------------
    // Invariant de symétrie de la fonction pure : l'ordre des deux couleurs
    // n'influence pas le ratio (le calcul repose sur clair/sombre, pas sur
    // texte/fond). Garantit la pièce réutilisée par la Property 12.
    // -------------------------------------------------------------------------
    Glados2<Color, Color>(
      _anyColor,
      _anyColor,
      ExploreConfig(numRuns: 200),
    ).test(
      'wcagContrastRatio est symétrique pour toute paire de couleurs',
      (Color a, Color b) {
        expect(wcagContrastRatio(a, b), wcagContrastRatio(b, a));
      },
    );

    // -------------------------------------------------------------------------
    // Invariant de bornes de la fonction pure : le ratio reste dans `[1, 21]`
    // pour toute paire (1 = couleurs identiques, 21 = noir pur sur blanc pur).
    // -------------------------------------------------------------------------
    Glados2<Color, Color>(
      _anyColor,
      _anyColor,
      ExploreConfig(numRuns: 200),
    ).test(
      "wcagContrastRatio reste dans l'intervalle [1.0, 21.0]",
      (Color a, Color b) {
        final ratio = wcagContrastRatio(a, b);
        expect(ratio, greaterThanOrEqualTo(1.0));
        expect(ratio, lessThanOrEqualTo(21.0));
      },
    );
  });
}
