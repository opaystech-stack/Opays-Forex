import 'package:flutter/material.dart';

import 'app_accessibility.dart';
import 'design_tokens.dart';

// La `Charte_Unifiee` expose ses jetons via `DesignTokens` (source unique).
// On réexporte ce symbole pour que tout fichier important `app_theme.dart`
// puisse référencer `DesignTokens` sans import additionnel (R16.2).
export 'design_tokens.dart';

/// Design system OpaysBiz — charte « ultra-propre, moderne et aérée ».
///
/// **Source unique de vérité : [DesignTokens]** (`design_tokens.dart`).
///
/// Les symboles ci-dessous ([AppColors], [AppRadii], [AppShadows],
/// [AppSpacing], [AppDurations]) sont conservés comme **façade de compatibilité**
/// renvoyant vers [DesignTokens]. [AppColors] est **déprécié** (alias historique
/// de `mobile-merchant-suite`) : tout nouveau code doit référencer [DesignTokens]
/// directement (R16.1, R16.2). Les valeurs sont strictement identiques afin de
/// garantir l'absence de régression visuelle (R16.3).
@Deprecated(
  'Utilisez DesignTokens (design_tokens.dart) — alias conservé pour '
  'compatibilité (R16.1). Les valeurs sont identiques.',
)
abstract final class AppColors {
  /// Fond principal. Alias de [DesignTokens.background].
  static const Color background = DesignTokens.background;

  /// Surfaces / cartes. Alias de [DesignTokens.surface].
  static const Color surface = DesignTokens.surface;

  /// Fonds secondaires. Alias de [DesignTokens.surfaceMuted].
  static const Color surfaceMuted = DesignTokens.surfaceMuted;

  /// Bordures discrètes. Alias de [DesignTokens.border].
  static const Color border = DesignTokens.border;

  /// Texte principal. Alias de [DesignTokens.textPrimary].
  static const Color textPrimary = DesignTokens.textPrimary;

  /// Texte secondaire. Alias de [DesignTokens.textSecondary].
  static const Color textSecondary = DesignTokens.textSecondary;

  /// Accent principal. Alias de [DesignTokens.accent].
  static const Color accent = DesignTokens.accent;

  /// Accent alternatif. Alias de [DesignTokens.accentBlue].
  static const Color accentBlue = DesignTokens.accentBlue;

  /// Couleur de succès. Alias de [DesignTokens.success].
  static const Color success = DesignTokens.success;

  /// Couleur d'alerte. Alias de [DesignTokens.danger].
  static const Color danger = DesignTokens.danger;

  /// Dégradé d'accent. Alias de [DesignTokens.accentGradient].
  static const LinearGradient accentGradient = DesignTokens.accentGradient;
}

/// Rayons d'arrondi standard — façade vers [DesignTokens] (source unique).
abstract final class AppRadii {
  static const double sm = DesignTokens.radiusSm;
  static const double md = DesignTokens.radiusMd;
  static const double lg = DesignTokens.radiusLg;
  static const double pill = DesignTokens.radiusPill;

  static const BorderRadius card = DesignTokens.borderRadiusCard;
  static const BorderRadius button = DesignTokens.borderRadiusButton;
}

/// Espacements harmonisés — façade vers [DesignTokens] (source unique).
abstract final class AppSpacing {
  static const double xs = DesignTokens.spaceXs;
  static const double sm = DesignTokens.spaceSm;
  static const double md = DesignTokens.spaceMd;
  static const double lg = DesignTokens.spaceLg;
  static const double xl = DesignTokens.spaceXl;
}

/// Ombres légères et douces — façade vers [DesignTokens] (source unique).
abstract final class AppShadows {
  static const List<BoxShadow> soft = DesignTokens.shadowSoft;
  static const List<BoxShadow> subtle = DesignTokens.shadowSubtle;
}

/// Durées d'animation standard — façade vers [DesignTokens] (source unique).
abstract final class AppDurations {
  static const Duration fast = DesignTokens.durationFast;
  static const Duration medium = DesignTokens.durationMedium;
  static const Duration slow = DesignTokens.durationSlow;
}

/// Construit le [ThemeData] de l'application à partir de la `Charte_Unifiee`
/// ([DesignTokens]).
abstract final class AppTheme {
  static ThemeData get light {
    const colorScheme = ColorScheme.light(
      primary: DesignTokens.accent,
      // R15.3 : tout texte/glyphe posé sur `primary` (turquoise) utilise le
      // bleu marine — seul le couple marine/turquoise dépasse 4.5:1 (5.68:1),
      // le blanc sur turquoise échouant (2.46:1).
      onPrimary: DesignTokens.textPrimary,
      secondary: DesignTokens.accentBlue,
      onSurface: DesignTokens.textPrimary,
      error: DesignTokens.danger,
    );

    final baseText = ThemeData.light().textTheme.apply(
          bodyColor: DesignTokens.textPrimary,
          displayColor: DesignTokens.textPrimary,
          fontFamily: DesignTokens.fontFamily,
        );

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: DesignTokens.background,
      canvasColor: DesignTokens.background,
      splashFactory: InkRipple.splashFactory,
      // R19.5 : réserve une zone tactile d'au moins 48 dp autour des composants
      // Material interactifs (boutons, cases, etc.), même au rendu compact.
      materialTapTargetSize: MaterialTapTargetSize.padded,
      textTheme: baseText.copyWith(
        titleLarge: baseText.titleLarge?.copyWith(
          fontWeight: DesignTokens.weightBold,
          color: DesignTokens.textPrimary,
        ),
        titleMedium: baseText.titleMedium?.copyWith(
          fontWeight: DesignTokens.weightSemiBold,
          color: DesignTokens.textPrimary,
        ),
        bodyMedium: baseText.bodyMedium?.copyWith(
          color: DesignTokens.textSecondary,
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: DesignTokens.background,
        surfaceTintColor: Colors.transparent,
        foregroundColor: DesignTokens.textPrimary,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: DesignTokens.textPrimary,
          fontSize: 20,
          fontWeight: DesignTokens.weightBold,
        ),
      ),
      cardTheme: const CardThemeData(
        color: DesignTokens.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(borderRadius: DesignTokens.borderRadiusCard),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: _FadeThroughPageTransitionsBuilder(),
          TargetPlatform.iOS: _FadeThroughPageTransitionsBuilder(),
          TargetPlatform.windows: _FadeThroughPageTransitionsBuilder(),
          TargetPlatform.macOS: _FadeThroughPageTransitionsBuilder(),
          TargetPlatform.linux: _FadeThroughPageTransitionsBuilder(),
        },
      ),
      inputDecorationTheme: const InputDecorationTheme(
        filled: true,
        fillColor: DesignTokens.surfaceMuted,
        contentPadding: EdgeInsets.symmetric(
          horizontal: DesignTokens.spaceMd,
          vertical: DesignTokens.spaceMd,
        ),
        border: OutlineInputBorder(
          borderRadius: DesignTokens.borderRadiusCard,
          borderSide: BorderSide.none,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: DesignTokens.borderRadiusCard,
          borderSide: BorderSide(color: DesignTokens.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: DesignTokens.borderRadiusCard,
          borderSide: BorderSide(color: DesignTokens.accent, width: 2),
        ),
        labelStyle: TextStyle(color: DesignTokens.textSecondary),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: DesignTokens.accent,
          // R15.3 : libellé en bleu marine sur fond turquoise (5.68:1).
          // Le blanc sur turquoise ne satisfait pas le seuil 4.5:1 (2.46:1).
          foregroundColor: DesignTokens.textPrimary,
          textStyle: const TextStyle(fontWeight: DesignTokens.weightBold),
          // R19.5 : cible tactile minimale 48×48 dp.
          minimumSize: AppAccessibility.minTouchTargetSize,
          padding: const EdgeInsets.symmetric(
            horizontal: DesignTokens.spaceLg,
            vertical: DesignTokens.spaceMd,
          ),
          shape: const RoundedRectangleBorder(
            borderRadius: DesignTokens.borderRadiusButton,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          // R15.3 : libellé en bleu marine (14:1 sur blanc). Le bleu d'accent
          // `#007BFF` n'atteint que 3.98:1 en texte et reste réservé au liseré.
          foregroundColor: DesignTokens.textPrimary,
          side: const BorderSide(color: DesignTokens.accentBlue),
          // R19.5 : cible tactile minimale 48×48 dp.
          minimumSize: AppAccessibility.minTouchTargetSize,
          padding: const EdgeInsets.symmetric(
            horizontal: DesignTokens.spaceLg,
            vertical: DesignTokens.spaceMd,
          ),
          shape: const RoundedRectangleBorder(
            borderRadius: DesignTokens.borderRadiusButton,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          // R15.3 : libellé en bleu marine (14:1). Le bleu d'accent `#007BFF`
          // en texte n'atteint que 3.98:1, sous le seuil AA pour texte normal.
          foregroundColor: DesignTokens.textPrimary,
          // R19.5 : cible tactile minimale 48×48 dp.
          minimumSize: AppAccessibility.minTouchTargetSize,
          padding: const EdgeInsets.symmetric(
            horizontal: DesignTokens.spaceMd,
            vertical: DesignTokens.spaceSm,
          ),
          shape: const RoundedRectangleBorder(
            borderRadius: DesignTokens.borderRadiusButton,
          ),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          foregroundColor: DesignTokens.textPrimary,
          // R19.5 : cible tactile minimale 48×48 dp.
          minimumSize: AppAccessibility.minTouchTargetSize,
        ),
      ),
      chipTheme: const ChipThemeData(
        backgroundColor: DesignTokens.surfaceMuted,
        side: BorderSide(color: DesignTokens.border),
        labelStyle: TextStyle(
          color: DesignTokens.textPrimary,
          fontWeight: DesignTokens.weightSemiBold,
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: DesignTokens.border,
        thickness: 1,
        space: DesignTokens.spaceLg,
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: DesignTokens.accent,
        linearTrackColor: DesignTokens.surfaceMuted,
        circularTrackColor: DesignTokens.surfaceMuted,
      ),
    );
  }
}

/// Transition de page « fade through » douce (fondu + léger zoom).
class _FadeThroughPageTransitionsBuilder extends PageTransitionsBuilder {
  const _FadeThroughPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final curved = CurvedAnimation(
      parent: animation,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    return FadeTransition(
      opacity: curved,
      child: ScaleTransition(
        scale: Tween<double>(begin: 0.97, end: 1).animate(curved),
        child: child,
      ),
    );
  }
}

// ===========================================================================
// Theme_App voice-first (spec mobile-voice-first-ui — Requirement 8)
// ===========================================================================
//
// La charte teal voice-first est désormais fusionnée dans la `Charte_Unifiee`
// (`DesignTokens`, registre teal foncé). Les symboles `VoiceFirstColors` /
// `VoiceFirstDimensions` / `VoiceFirstTheme` restent exposés par
// `core/theme/voice_first_theme.dart` ; `VoiceFirstColors` y est conservé comme
// alias déprécié pointant vers `DesignTokens` (source unique).
