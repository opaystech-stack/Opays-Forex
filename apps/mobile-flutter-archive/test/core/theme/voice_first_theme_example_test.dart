import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';

/// Tests d'exemple du Theme_App voice-first (tâche 2.3).
///
/// Valident, par des exemples concrets, la charte teal et les tokens du
/// Theme_App voice-first :
///  * R8.1 — couleur primaire teal foncé `#0F2A36` ;
///  * R8.2 — couleur d'accentuation teal `#2A9D8F` ;
///  * R8.3 — le Theme_App est applicable : `VoiceFirstTheme.light` construit
///    un [ThemeData] dont la `ColorScheme` porte la charte teal
///    (primary/secondary) et expose des tokens de dimension exploitables par
///    les trois surfaces (Ecran_Accueil, Popup_Confirmation, Liste_Catalogue).
///
/// Complète le test de propriété de contraste
/// (`voice_first_theme_contrast_property_test.dart`, Property 12) par une
/// vérification d'exemples des valeurs exactes de la charte.
void main() {
  group('R8.1 — couleur primaire teal foncé #0F2A36', () {
    test('DesignTokens.voicePrimary vaut exactement Color(0xFF0F2A36)', () {
      expect(DesignTokens.voicePrimary, const Color(0xFF0F2A36));
    });
  });

  group("R8.2 — couleur d'accentuation teal #2A9D8F", () {
    test('DesignTokens.voiceAccent vaut exactement Color(0xFF2A9D8F)', () {
      expect(DesignTokens.voiceAccent, const Color(0xFF2A9D8F));
    });
  });

  group('R8.3 — le Theme_App voice-first est applicable', () {
    test('VoiceFirstTheme.light construit un ThemeData teal', () {
      final theme = VoiceFirstTheme.light;

      expect(theme, isA<ThemeData>());

      // La ColorScheme porte la charte teal en primary/secondary (R8.1/R8.2).
      expect(theme.colorScheme.primary, DesignTokens.voicePrimary);
      expect(theme.colorScheme.secondary, DesignTokens.voiceAccent);
      expect(theme.colorScheme.onPrimary, DesignTokens.onVoicePrimary);
      expect(theme.colorScheme.onSecondary, DesignTokens.onVoiceAccent);
      expect(theme.colorScheme.surface, DesignTokens.voiceSurface);

      // Le fond des surfaces dominantes reste teal foncé.
      expect(theme.scaffoldBackgroundColor, DesignTokens.voicePrimary);
      expect(theme.canvasColor, DesignTokens.voicePrimary);
    });

    testWidgets('le ThemeData teal est applicable à une surface rendue',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: VoiceFirstTheme.light,
          home: const Scaffold(body: SizedBox.shrink()),
        ),
      );

      final BuildContext context = tester.element(find.byType(Scaffold));
      final scheme = Theme.of(context).colorScheme;

      expect(scheme.primary, DesignTokens.voicePrimary);
      expect(scheme.secondary, DesignTokens.voiceAccent);
    });

    test('les tokens de dimension respectent les seuils de la charte', () {
      // Bouton_Micro géant ≥ 96 dp (R1.2).
      expect(VoiceFirstDimensions.micButtonDp, 96);
      // Cible tactile minimale ≥ 48 dp (R4.3, R7.1).
      expect(VoiceFirstDimensions.minTouchTargetDp, 48);
      // Libellé de liste ≥ 18 sp (R7.2).
      expect(VoiceFirstDimensions.listLabelSp, 18);
      // Total du récapitulatif strictement plus grand que les autres champs
      // (R4.6).
      expect(
        VoiceFirstDimensions.summaryTotalSp,
        greaterThan(VoiceFirstDimensions.summaryFieldSp),
      );
    });
  });
}
