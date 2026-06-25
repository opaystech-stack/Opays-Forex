import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/localization/app_localization.dart';
import 'package:opaysbiz/core/theme/app_accessibility.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/widgets/accessible_tap_target.dart';

/// Tests des règles transversales d'accessibilité (tâche 18.2).
///
///  * R19.5 — cibles tactiles ≥ 48×48 dp pour les éléments interactifs ;
///  * R19.6 — contraste texte/fond ≥ 4.5:1 pour les paires du thème ;
///  * R19.7 — français forcé, sans bascule de langue.
void main() {
  group('R19.6 — contraste ≥ 4.5:1 des paires texte/fond du thème', () {
    test('le helper ColorContrast respecte les bornes WCAG', () {
      // Noir pur sur blanc pur = 21:1 ; couleurs identiques = 1:1.
      expect(
        ColorContrast.ratio(const Color(0xFF000000), const Color(0xFFFFFFFF)),
        closeTo(21, 0.01),
      );
      expect(
        ColorContrast.ratio(DesignTokens.accent, DesignTokens.accent),
        closeTo(1, 0.001),
      );
    });

    test('le texte principal/secondaire passe AA sur les fonds clairs', () {
      for (final bg in const [DesignTokens.background, DesignTokens.surfaceMuted]) {
        expect(
          ColorContrast.meetsAA(DesignTokens.textPrimary, bg),
          isTrue,
          reason: 'textPrimary sur $bg',
        );
        expect(
          ColorContrast.meetsAA(DesignTokens.textSecondary, bg),
          isTrue,
          reason: 'textSecondary sur $bg',
        );
      }
    });

    test('les couleurs d accentuation/sémantiques échouent en TEXTE (règle)', () {
      // Garde-fou documentaire : ces couleurs ne doivent pas servir de texte
      // sur fond clair — d'où l'usage de textPrimary/textSecondary à la place.
      for (final c in const [
        DesignTokens.accent,
        DesignTokens.accentBlue,
        DesignTokens.success,
        DesignTokens.danger,
      ]) {
        expect(
          ColorContrast.meetsAA(c, DesignTokens.background),
          isFalse,
          reason: '$c ne doit pas être utilisée comme texte sur blanc',
        );
      }
    });

    test('les libellés de boutons du thème passent AA sur leur fond', () {
      final theme = AppTheme.light;

      Color fg(ButtonStyle? s) =>
          s!.foregroundColor!.resolve(<WidgetState>{})!;
      Color? bg(ButtonStyle? s) => s!.backgroundColor?.resolve(<WidgetState>{});

      // FilledButton : marine sur turquoise.
      final filled = theme.filledButtonTheme.style;
      expect(fg(filled), DesignTokens.textPrimary);
      expect(bg(filled), DesignTokens.accent);
      expect(ColorContrast.meetsAA(fg(filled), bg(filled)!), isTrue);

      // OutlinedButton & TextButton : marine sur fond clair de l'écran.
      for (final style in [
        theme.outlinedButtonTheme.style,
        theme.textButtonTheme.style,
      ]) {
        expect(fg(style), DesignTokens.textPrimary);
        expect(
          ColorContrast.meetsAA(fg(style), DesignTokens.background),
          isTrue,
        );
      }
    });
  });

  group('R19.5 — cibles tactiles ≥ 48 dp', () {
    test('les tokens d accessibilité valent 48 dp', () {
      expect(AppAccessibility.minTouchTargetDp, 48);
      expect(AppAccessibility.minTouchTargetSize, const Size(48, 48));
      expect(AppAccessibility.meetsTouchTarget(const Size(48, 48)), isTrue);
      expect(AppAccessibility.meetsTouchTarget(const Size(47, 48)), isFalse);
    });

    test('le thème réserve des cibles tactiles ≥ 48 dp', () {
      final theme = AppTheme.light;
      expect(theme.materialTapTargetSize, MaterialTapTargetSize.padded);
      for (final style in [
        theme.filledButtonTheme.style,
        theme.outlinedButtonTheme.style,
        theme.textButtonTheme.style,
      ]) {
        final min = style!.minimumSize!.resolve(<WidgetState>{})!;
        expect(min.width, greaterThanOrEqualTo(48));
        expect(min.height, greaterThanOrEqualTo(48));
      }
    });

    testWidgets('un FilledButton rendu mesure au moins 48×48 dp',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Center(
              child: FilledButton(onPressed: () {}, child: const Text('OK')),
            ),
          ),
        ),
      );
      final size = tester.getSize(find.byType(FilledButton));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));
    });

    testWidgets('AccessibleTapTarget impose une zone ≥ 48 dp et le libellé',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Center(
              child: AccessibleTapTarget(
                semanticLabel: 'Ajouter',
                onTap: () {},
                child: const Icon(Icons.add, size: 16),
              ),
            ),
          ),
        ),
      );
      final size = tester.getSize(find.byType(AccessibleTapTarget));
      expect(size.width, greaterThanOrEqualTo(48));
      expect(size.height, greaterThanOrEqualTo(48));
    });
  });

  group('R19.7 — français forcé, sans bascule de langue', () {
    test('la locale unique est le français', () {
      expect(AppLocalization.locale, const Locale('fr'));
      expect(AppLocalization.supportedLocales, const [Locale('fr')]);
    });

    test('la résolution ignore la langue de l appareil', () {
      for (final device in const [
        Locale('en'),
        Locale('sw'),
        Locale('ln'),
        null,
      ]) {
        expect(
          AppLocalization.localeResolutionCallback(
            device,
            AppLocalization.supportedLocales,
          ),
          const Locale('fr'),
        );
      }
    });

    test('les delegates Material/Widgets/Cupertino sont fournis', () {
      expect(
        AppLocalization.localizationsDelegates,
        containsAll(<LocalizationsDelegate<dynamic>>[
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ]),
      );
    });
  });
}
