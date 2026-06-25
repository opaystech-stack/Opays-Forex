import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/core/widgets/voice_mode_overlay.dart';

/// Tests du `Mode_Vocal` (`VoiceModeOverlay`) — Requirement 17.
///
/// Vérifie que l'overlay sombre est posé par-dessus la `Charte_Unifiee` pendant
/// la capture (R17.1), réutilise les jetons teal foncé de `DesignTokens` (R17.2),
/// est retiré en fin de capture (R17.3) et maintient un contraste ≥ 4.5:1 (R17.4).
void main() {
  Widget host({required bool active, VoidCallback? onCancel}) {
    return MaterialApp(
      theme: AppTheme.light,
      home: Scaffold(
        body: VoiceModeOverlay(
          active: active,
          message: 'Parlez maintenant',
          onCancel: onCancel,
          content: const SizedBox(
            key: ValueKey('mic'),
            width: 96,
            height: 96,
          ),
          child: const Text('Charte unifiée dessous'),
        ),
      ),
    );
  }

  testWidgets('R17.1 — overlay sombre présent par-dessus la charte pendant la capture',
      (tester) async {
    await tester.pumpWidget(host(active: true));
    await tester.pumpAndSettle();

    // L'enfant `Charte_Unifiee` reste dans l'arbre (overlay PAR-DESSUS).
    expect(find.text('Charte unifiée dessous'), findsOneWidget);
    // Le panneau du Mode_Vocal est rendu.
    expect(find.byKey(const ValueKey('voice-mode-panel')), findsOneWidget);
    expect(find.text('Mode vocal'), findsOneWidget);
    expect(find.byKey(const ValueKey('mic')), findsOneWidget);
  });

  testWidgets("R17.3 — overlay retiré de l'arbre en fin de capture",
      (tester) async {
    await tester.pumpWidget(host(active: true));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('voice-mode-panel')), findsOneWidget);

    // Fin de capture : active = false ⇒ le panneau est retiré.
    await tester.pumpWidget(host(active: false));
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('voice-mode-panel')), findsNothing);
    expect(find.text('Mode vocal'), findsNothing);
    // La `Charte_Unifiee` reste affichée seule.
    expect(find.text('Charte unifiée dessous'), findsOneWidget);
  });

  testWidgets('R17.2 — réutilise exclusivement les jetons teal foncé de DesignTokens',
      (tester) async {
    expect(VoiceModeOverlay.background, DesignTokens.voicePrimary);
    expect(VoiceModeOverlay.foreground, DesignTokens.onVoicePrimary);
    expect(VoiceModeOverlay.foregroundMuted, DesignTokens.onVoicePrimaryMuted);
  });

  test('R17.4 — contraste du Mode_Vocal ≥ 4.5:1', () {
    expect(VoiceModeOverlay.meetsContrast(), isTrue);
    expect(
      wcagContrastRatio(
        VoiceModeOverlay.foreground,
        VoiceModeOverlay.background,
      ),
      greaterThanOrEqualTo(VoiceFirstTheme.minContrastRatio),
    );
    expect(
      wcagContrastRatio(
        VoiceModeOverlay.foregroundMuted,
        VoiceModeOverlay.background,
      ),
      greaterThanOrEqualTo(VoiceFirstTheme.minContrastRatio),
    );
  });
}
