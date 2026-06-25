import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/localization/app_localization.dart';
import 'package:opaysbiz/core/theme/app_accessibility.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';

/// Tests de charte graphique & accessibilité (tâche 18.3).
///
/// Complète `accessibility_rules_test.dart` (qui couvre déjà R19.5/19.6/19.7
/// côté tokens et helpers) en validant :
///  * R19.1 — fonds `#FFFFFF` / `#F4F6F8` ;
///  * R19.2 — texte `#032B5B` ;
///  * R19.3 — accents `#00B4D8` / `#007BFF` ;
///  * R19.4 — coins arrondis 16 px + ombres douces ;
///  * R19.6 — contraste texte/fond ≥ 4.5:1 mesuré sur les couples de la charte ;
///  * R19.5 — cibles tactiles ≥ 48 dp sur des widgets interactifs rendus ;
///  * R19.7 — libellés français quelle que soit la locale de l'appareil.
void main() {
  group('R19.1 — fonds blancs / gris très clair', () {
    test('les tokens de fond respectent la charte', () {
      expect(DesignTokens.background, const Color(0xFFFFFFFF));
      expect(DesignTokens.surface, const Color(0xFFFFFFFF));
      expect(DesignTokens.surfaceMuted, const Color(0xFFF4F6F8));
    });

    test('le ThemeData applique le fond blanc aux surfaces principales', () {
      final theme = AppTheme.light;
      expect(theme.scaffoldBackgroundColor, const Color(0xFFFFFFFF));
      expect(theme.canvasColor, const Color(0xFFFFFFFF));
      expect(theme.cardTheme.color, const Color(0xFFFFFFFF));
      expect(theme.inputDecorationTheme.fillColor, const Color(0xFFF4F6F8));
    });

    testWidgets('un Scaffold rendu adopte le fond blanc de la charte',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: const Scaffold(body: SizedBox.shrink()),
        ),
      );
      final scaffold = tester.widget<Material>(
        find
            .descendant(
              of: find.byType(Scaffold),
              matching: find.byType(Material),
            )
            .first,
      );
      expect(scaffold.color, const Color(0xFFFFFFFF));
    });
  });

  group('R19.2 — texte bleu marine', () {
    test('le token de texte principal vaut #032B5B', () {
      expect(DesignTokens.textPrimary, const Color(0xFF032B5B));
    });

    test('le textTheme et la colorScheme utilisent le marine', () {
      final theme = AppTheme.light;
      expect(theme.colorScheme.onSurface, const Color(0xFF032B5B));
      expect(theme.textTheme.titleLarge?.color, const Color(0xFF032B5B));
      expect(theme.appBarTheme.foregroundColor, const Color(0xFF032B5B));
    });
  });

  group('R19.3 — accents turquoise / bleu vif', () {
    test('les tokens d accent respectent la charte', () {
      expect(DesignTokens.accent, const Color(0xFF00B4D8));
      expect(DesignTokens.accentBlue, const Color(0xFF007BFF));
    });

    test('la colorScheme expose les accents en primary/secondary', () {
      final theme = AppTheme.light;
      expect(theme.colorScheme.primary, const Color(0xFF00B4D8));
      expect(theme.colorScheme.secondary, const Color(0xFF007BFF));
    });

    test('le dégradé d accent enchaîne bleu vif puis turquoise', () {
      expect(
        DesignTokens.accentGradient.colors,
        const [Color(0xFF007BFF), Color(0xFF00B4D8)],
      );
    });
  });

  group('R19.4 — coins arrondis 16 px + ombres douces', () {
    test('les rayons de carte et de bouton valent 16 px', () {
      expect(AppRadii.md, 16);
      expect(
        AppRadii.card,
        const BorderRadius.all(Radius.circular(16)),
      );
      expect(
        AppRadii.button,
        const BorderRadius.all(Radius.circular(16)),
      );
    });

    test('le cardTheme applique des coins arrondis de 16 px', () {
      final theme = AppTheme.light;
      final shape = theme.cardTheme.shape! as RoundedRectangleBorder;
      expect(
        shape.borderRadius,
        const BorderRadius.all(Radius.circular(16)),
      );
    });

    test('les boutons du thème utilisent un rayon de 16 px', () {
      final theme = AppTheme.light;
      for (final style in [
        theme.filledButtonTheme.style,
        theme.outlinedButtonTheme.style,
        theme.textButtonTheme.style,
      ]) {
        final shape =
            style!.shape!.resolve(<WidgetState>{})! as RoundedRectangleBorder;
        expect(
          shape.borderRadius,
          const BorderRadius.all(Radius.circular(16)),
          reason: 'rayon de bouton attendu = 16 px',
        );
      }
    });

    test('les ombres de la charte sont douces (floues, peu opaques)', () {
      expect(AppShadows.soft, isNotEmpty);
      for (final shadow in [...AppShadows.soft, ...AppShadows.subtle]) {
        // Ombre « douce » : flou prononcé et faible opacité (alpha < 0.1).
        expect(shadow.blurRadius, greaterThanOrEqualTo(8));
        expect(shadow.color.a, lessThan(0.1));
      }
    });
  });

  group('R19.6 — contraste texte/fond ≥ 4.5:1 (mesuré)', () {
    test('le texte de la charte dépasse 4.5:1 sur les fonds clairs', () {
      for (final bg in const [DesignTokens.background, DesignTokens.surfaceMuted]) {
        expect(
          ColorContrast.ratio(DesignTokens.textPrimary, bg),
          greaterThanOrEqualTo(4.5),
          reason: 'textPrimary sur $bg',
        );
        expect(
          ColorContrast.ratio(DesignTokens.textSecondary, bg),
          greaterThanOrEqualTo(4.5),
          reason: 'textSecondary sur $bg',
        );
      }
    });

    test('le libellé marine sur fond turquoise (FilledButton) dépasse 4.5:1',
        () {
      expect(
        ColorContrast.ratio(DesignTokens.textPrimary, DesignTokens.accent),
        greaterThanOrEqualTo(4.5),
      );
    });
  });

  group('R19.5 — cibles tactiles ≥ 48 dp (widgets rendus)', () {
    testWidgets('les widgets interactifs clés mesurent ≥ 48×48 dp',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  FilledButton(onPressed: () {}, child: const Text('Vendre')),
                  OutlinedButton(
                    onPressed: () {},
                    child: const Text('Annuler'),
                  ),
                  IconButton(
                    onPressed: () {},
                    icon: const Icon(Icons.add),
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      for (final finder in [
        find.byType(FilledButton),
        find.byType(OutlinedButton),
        find.byType(IconButton),
      ]) {
        final size = tester.getSize(finder);
        expect(size.width, greaterThanOrEqualTo(48), reason: '$finder largeur');
        expect(
          size.height,
          greaterThanOrEqualTo(48),
          reason: '$finder hauteur',
        );
      }
    });
  });

  group('R19.7 — français forcé sous plusieurs locales', () {
    for (final device in const <Locale?>[
      Locale('en'),
      Locale('en', 'US'),
      Locale('sw'),
      Locale('ln'),
      Locale('ar'),
      null,
    ]) {
      testWidgets('locale appareil=$device → libellés en français',
          (tester) async {
        late BuildContext captured;
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light,
            locale: device,
            supportedLocales: AppLocalization.supportedLocales,
            localizationsDelegates: AppLocalization.localizationsDelegates,
            localeResolutionCallback: AppLocalization.localeResolutionCallback,
            home: Builder(
              builder: (context) {
                captured = context;
                return const Scaffold(body: Text('Tableau de bord'));
              },
            ),
          ),
        );

        // La locale résolue est toujours le français, sans bascule de langue.
        expect(Localizations.localeOf(captured), const Locale('fr'));

        // Les libellés natifs Material sont rendus en français
        // (anglais : « Cancel » ; français : « Annuler »).
        final materialL10n = MaterialLocalizations.of(captured);
        expect(
          materialL10n.cancelButtonLabel.toLowerCase(),
          contains('annul'),
        );

        // Le libellé applicatif français est bien affiché.
        expect(find.text('Tableau de bord'), findsOneWidget);
      });
    }
  });
}
