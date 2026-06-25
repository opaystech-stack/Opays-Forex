import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'design_tokens.dart';

// Le `Mode_Vocal` réutilise les jetons de la `Charte_Unifiee` (`DesignTokens`,
// registre teal foncé) sans introduire de seconde feuille de style (R17.2).
// On réexporte `DesignTokens` pour que les surfaces voice-first y accèdent
// sans import additionnel (R16.2).
export 'design_tokens.dart';

/// Theme_App **voice-first** (spec `mobile-voice-first-ui` — Requirement 8),
/// désormais branché sur la `Charte_Unifiee` ([DesignTokens]).
///
/// Ce fichier expose :
///  * [VoiceFirstColors] — **alias déprécié** du registre teal foncé de
///    [DesignTokens] (source unique, R16.1) ;
///  * [VoiceFirstDimensions] — tokens de dimension en dp (longueurs/cibles) et
///    sp (tailles de police) ;
///  * [wcagContrastRatio] — utilitaire **pur** calculant le ratio de contraste
///    WCAG 2.x entre deux couleurs (pièce réutilisable des Propriétés 12 et 18) ;
///  * [VoiceFirstTheme] — façade (seuil AA, helper de contraste, [ThemeData]).
///
/// Aucune dépendance réseau, aucun effet de bord : tout est pur et testable.

/// Couleurs de la charte voice-first — **alias déprécié** vers [DesignTokens].
///
/// Conservé pour compatibilité de migration (R16.2, R16.3) : les valeurs sont
/// strictement identiques à celles du registre teal foncé de [DesignTokens].
/// Tout nouveau code doit référencer [DesignTokens] directement.
@Deprecated(
  'Utilisez DesignTokens (design_tokens.dart) — alias conservé pour '
  'compatibilité (R16.1). Les valeurs sont identiques.',
)
abstract final class VoiceFirstColors {
  /// Couleur primaire teal foncé. Alias de [DesignTokens.voicePrimary].
  static const Color primary = DesignTokens.voicePrimary;

  /// Couleur d'accentuation teal. Alias de [DesignTokens.voiceAccent].
  static const Color accent = DesignTokens.voiceAccent;

  /// Surface teal foncé. Alias de [DesignTokens.voiceSurface].
  static const Color surface = DesignTokens.voiceSurface;

  /// Texte/glyphes sur fond teal. Alias de [DesignTokens.onVoicePrimary].
  static const Color onPrimary = DesignTokens.onVoicePrimary;

  /// Texte secondaire teal. Alias de [DesignTokens.onVoicePrimaryMuted].
  static const Color onPrimaryMuted = DesignTokens.onVoicePrimaryMuted;

  /// Texte/glyphes sur l'accent. Alias de [DesignTokens.onVoiceAccent].
  static const Color onAccent = DesignTokens.onVoiceAccent;
}

/// Tokens de dimension voice-first, en unités logiques Flutter
/// (**dp** pour les longueurs/cibles tactiles, **sp** pour les tailles de
/// police). Centralise les seuils chiffrés des Requirements 1, 4 et 7 afin
/// qu'aucune surface ne les redéfinisse en dur.
abstract final class VoiceFirstDimensions {
  /// Côté minimal du Bouton_Micro géant : 96 dp (Requirement 1.2).
  static const double micButtonDp = 96;

  /// Cible tactile minimale (boutons popup, tuiles de liste) : 48 dp
  /// (Requirements 4.3, 7.1).
  static const double minTouchTargetDp = 48;

  /// Taille de police minimale du libellé principal de liste : 18 sp
  /// (Requirement 7.2).
  static const double listLabelSp = 18;

  /// Taille de police des champs du récapitulatif (produit, quantité, prix).
  static const double summaryFieldSp = 20;

  /// Taille de police du montant total — strictement supérieure aux autres
  /// champs du récapitulatif (Requirement 4.6).
  static const double summaryTotalSp = 32;

  /// Nombre maximal d'éléments visibles simultanément en portrait sur un
  /// écran d'entrée de gamme (Requirement 7.3).
  static const int maxVisibleListItems = 6;
}

/// Seuil de contraste WCAG 2.1 niveau AA pour le texte normal (Requirement 7.4).
const double kVoiceFirstMinContrastRatio = 4.5;

/// Calcule le **ratio de contraste WCAG 2.x** entre deux couleurs.
///
/// Fonction **pure** (déterministe, sans effet de bord) renvoyant une valeur
/// dans l'intervalle `[1.0, 21.0]` :
///  * `1.0` = couleurs identiques ;
///  * `21.0` = noir pur sur blanc pur.
///
/// Le calcul suit la définition WCAG 2.x :
/// `(L_clair + 0.05) / (L_sombre + 0.05)`, où `L` est la **luminance relative**
/// de chaque couleur. La luminance relative est obtenue via
/// [Color.computeLuminance], qui implémente exactement la linéarisation sRGB et
/// les coefficients perceptuels `0.2126 R + 0.7152 G + 0.0722 B` définis par
/// WCAG 2.x. Le canal alpha est ignoré (couleurs supposées opaques).
///
/// Pièce réutilisable des Propriétés 12 et 18 : utilisable par les tests
/// PBT/widget comme par les surfaces de la `Charte_Unifiee`.
double wcagContrastRatio(Color a, Color b) {
  final la = a.computeLuminance();
  final lb = b.computeLuminance();
  final lighter = math.max(la, lb);
  final darker = math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/// Façade du Theme_App voice-first : seuil AA, helper de contraste et
/// construction du [ThemeData] teal (`Mode_Vocal`) à partir de [DesignTokens].
abstract final class VoiceFirstTheme {
  /// Seuil de contraste AA réutilisable (≥ 4.5:1, Requirement 7.4).
  static const double minContrastRatio = kVoiceFirstMinContrastRatio;

  /// Ratio de contraste WCAG entre deux couleurs (alias de [wcagContrastRatio]).
  static double contrastRatio(Color a, Color b) => wcagContrastRatio(a, b);

  /// `true` ssi le contraste entre [foreground] et [background] satisfait le
  /// seuil AA pour le texte normal (≥ 4.5:1, Requirement 7.4).
  static bool meetsContrastAA(Color foreground, Color background) =>
      wcagContrastRatio(foreground, background) >= minContrastRatio;

  /// [ThemeData] teal de l'expérience voice-first, branché sur le registre teal
  /// foncé de la `Charte_Unifiee` ([DesignTokens]).
  static ThemeData get light {
    const colorScheme = ColorScheme.dark(
      primary: DesignTokens.voicePrimary,
      onPrimary: DesignTokens.onVoicePrimary,
      secondary: DesignTokens.voiceAccent,
      onSecondary: DesignTokens.onVoiceAccent,
      surface: DesignTokens.voiceSurface,
    );

    return ThemeData(
      colorScheme: colorScheme,
      scaffoldBackgroundColor: DesignTokens.voicePrimary,
      canvasColor: DesignTokens.voicePrimary,
    );
  }
}
