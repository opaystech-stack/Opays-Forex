import 'package:flutter/material.dart';

/// Source **UNIQUE** de jetons de design de la `Charte_Unifiee` (R15.2, R16.1).
///
/// `DesignTokens` fusionne les deux chartes historiques en une charte premium
/// unique : un registre **clair/navy** (issu de l'ancien `AppColors` de
/// `mobile-merchant-suite`) pour les surfaces standard et un registre **teal
/// foncé** (issu de l'ancien `VoiceFirstColors` de `mobile-voice-first-ui`)
/// pour le `Mode_Vocal` traité comme un état visuel (overlay sombre).
///
/// Cette classe centralise désormais **couleurs, typographie et espacement**
/// (R15.2). `AppColors` et `VoiceFirstColors` deviennent de simples alias
/// dépréciés pointant vers ces jetons (migration sans casse — R16.2, R16.3),
/// et les écrans des trois specs existantes référencent `DesignTokens`.
///
/// ## Règle transversale de contraste (R15.3)
/// Les accents teal/turquoise ([accent], [voiceAccent]) et les couleurs
/// sémantiques ([success], [danger]) n'atteignent **pas** le ratio 4.5:1 en
/// tant que *texte* sur fond clair : ils sont réservés aux **aplats, liserés,
/// icônes et jauges**. Pour tout **texte**, utiliser [textPrimary] (marine,
/// ≈ 14:1) ou [textSecondary] (≈ 5:1) sur fond clair, et [onVoicePrimary] /
/// [onVoicePrimaryMuted] sur fond teal foncé.
abstract final class DesignTokens {
  // ---------------------------------------------------------------------------
  // Couleurs — registre clair / navy (surfaces standard, R15.1)
  // ---------------------------------------------------------------------------

  /// Fond principal : blanc pur.
  static const Color background = Color(0xFFFFFFFF);

  /// Surfaces / cartes : blanc pur (différenciées par l'ombre douce).
  static const Color surface = Color(0xFFFFFFFF);

  /// Zones de séparation / fonds secondaires : gris très clair.
  static const Color surfaceMuted = Color(0xFFF4F6F8);

  /// Bordures discrètes (légèrement plus soutenues que [surfaceMuted]).
  static const Color border = Color(0xFFE3E8EE);

  /// Texte principal : bleu marine sombre (contraste ≈ 14:1 sur blanc).
  static const Color textPrimary = Color(0xFF032B5B);

  /// Texte secondaire : bleu marine désaturé (≈ 5:1 sur blanc).
  static const Color textSecondary = Color(0xFF5B6B82);

  /// Accent principal : turquoise brillant (aplats/icônes/jauges, R15.1).
  static const Color accent = Color(0xFF00B4D8);

  /// Accent alternatif : bleu vif (dégradés/liserés de boutons).
  static const Color accentBlue = Color(0xFF007BFF);

  /// Couleur de succès (validation de vente, score élevé).
  static const Color success = Color(0xFF1FB57A);

  /// Couleur d'alerte / erreur.
  static const Color danger = Color(0xFFE5484D);

  /// Dégradé d'accent (jauges, en-têtes, boutons proéminents).
  static const LinearGradient accentGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [accentBlue, accent],
  );

  // ---------------------------------------------------------------------------
  // Couleurs — registre teal foncé (Mode_Vocal / overlay sombre, R17)
  // ---------------------------------------------------------------------------

  /// Couleur primaire teal foncé `#0F2A36` : fond dominant du `Mode_Vocal`.
  static const Color voicePrimary = Color(0xFF0F2A36);

  /// Accent teal `#2A9D8F` : Bouton_Micro, états actifs (aplats/icônes).
  static const Color voiceAccent = Color(0xFF2A9D8F);

  /// Surface légèrement plus claire que [voicePrimary] (cartes, bottom-sheet).
  static const Color voiceSurface = Color(0xFF163945);

  /// Texte/glyphes sur [voicePrimary]/[voiceSurface] : blanc pur (≈ 14.9:1).
  static const Color onVoicePrimary = Color(0xFFFFFFFF);

  /// Texte secondaire sur fond teal foncé : gris teal très clair (≥ 4.5:1).
  static const Color onVoicePrimaryMuted = Color(0xFFCFE0E4);

  /// Texte/glyphes sur l'[voiceAccent] : teal très sombre (contraste AA).
  static const Color onVoiceAccent = Color(0xFF04181F);

  // ---------------------------------------------------------------------------
  // Typographie (R15.2)
  // ---------------------------------------------------------------------------

  /// Famille de police de l'application.
  static const String fontFamily = 'Roboto';

  /// Graisse des titres principaux.
  static const FontWeight weightBold = FontWeight.w700;

  /// Graisse des sous-titres / libellés proéminents.
  static const FontWeight weightSemiBold = FontWeight.w600;

  // ---------------------------------------------------------------------------
  // Espacement — multiples de 4 (R15.2)
  // ---------------------------------------------------------------------------

  /// Espacement extra-small : 4 dp.
  static const double spaceXs = 4;

  /// Espacement small : 8 dp.
  static const double spaceSm = 8;

  /// Espacement medium : 16 dp.
  static const double spaceMd = 16;

  /// Espacement large : 24 dp.
  static const double spaceLg = 24;

  /// Espacement extra-large : 32 dp.
  static const double spaceXl = 32;

  // ---------------------------------------------------------------------------
  // Rayons d'arrondi (R15.2)
  // ---------------------------------------------------------------------------

  /// Rayon small : 12 px.
  static const double radiusSm = 12;

  /// Rayon medium (cartes et boutons) : 16 px.
  static const double radiusMd = 16;

  /// Rayon large : 24 px.
  static const double radiusLg = 24;

  /// Rayon « pilule » (badges, jauges arrondies).
  static const double radiusPill = 999;

  /// Rayon de carte prêt à l'emploi.
  static const BorderRadius borderRadiusCard =
      BorderRadius.all(Radius.circular(radiusMd));

  /// Rayon de bouton prêt à l'emploi.
  static const BorderRadius borderRadiusButton =
      BorderRadius.all(Radius.circular(radiusMd));

  // ---------------------------------------------------------------------------
  // Ombres (R15.2)
  // ---------------------------------------------------------------------------

  /// Ombre douce (élévation visuelle sans dureté).
  static const List<BoxShadow> shadowSoft = [
    BoxShadow(
      color: Color(0x14032B5B), // bleu marine très transparent
      blurRadius: 18,
      offset: Offset(0, 8),
    ),
  ];

  /// Ombre subtile (cartes secondaires).
  static const List<BoxShadow> shadowSubtle = [
    BoxShadow(
      color: Color(0x0D032B5B),
      blurRadius: 10,
      offset: Offset(0, 4),
    ),
  ];

  // ---------------------------------------------------------------------------
  // Durées d'animation (cohérence des micro-interactions)
  // ---------------------------------------------------------------------------

  /// Durée rapide : 150 ms.
  static const Duration durationFast = Duration(milliseconds: 150);

  /// Durée moyenne : 280 ms.
  static const Duration durationMedium = Duration(milliseconds: 280);

  /// Durée lente : 450 ms.
  static const Duration durationSlow = Duration(milliseconds: 450);
}
