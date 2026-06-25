import 'dart:math' as math;

import 'package:flutter/widgets.dart';

/// Règles transversales d'accessibilité OpaysBiz (couche `core`, sans I/O).
///
/// Centralise les seuils issus de la charte et des exigences d'accessibilité :
///  * **R19.5** — cible tactile d'au moins 48×48 dp pour chaque élément
///    interactif principal ;
///  * **R19.6** — ratio de contraste texte/fond d'au moins 4.5:1.
///
/// Aucun écran ne doit redéfinir ces valeurs en dur : tout passe par
/// [AppAccessibility] (constantes/contraintes) et [ColorContrast] (calcul de
/// contraste WCAG), en complément des tokens visuels d'`AppTheme`.
abstract final class AppAccessibility {
  /// Dimension minimale (largeur ET hauteur) d'une cible tactile, en dp.
  ///
  /// Valeur recommandée par Material Design et WCAG 2.1 (critère 2.5.5) : 48 dp.
  static const double minTouchTargetDp = 48;

  /// Ratio de contraste minimal entre un texte et son arrière-plan.
  ///
  /// WCAG 2.1 niveau AA, texte normal : 4.5:1.
  static const double minContrastRatio = 4.5;

  /// Taille minimale réutilisable pour les cibles tactiles (48×48 dp).
  static const Size minTouchTargetSize = Size(
    minTouchTargetDp,
    minTouchTargetDp,
  );

  /// Contraintes de boîte garantissant une cible tactile ≥ 48×48 dp.
  ///
  /// À appliquer via `ConstrainedBox(constraints: minTouchTargetConstraints)`
  /// autour de tout élément interactif dont la taille intrinsèque pourrait être
  /// inférieure au seuil (petites icônes, puces, etc.).
  static const BoxConstraints minTouchTargetConstraints = BoxConstraints(
    minWidth: minTouchTargetDp,
    minHeight: minTouchTargetDp,
  );

  /// Indique si [size] satisfait la cible tactile minimale (R19.5).
  static bool meetsTouchTarget(Size size) =>
      size.width >= minTouchTargetDp && size.height >= minTouchTargetDp;
}

/// Calcul de contraste WCAG entre deux couleurs (helper réutilisable, R19.6).
///
/// S'appuie sur la luminance relative définie par WCAG 2.1. Les couleurs sont
/// supposées opaques (le canal alpha est ignoré, comme `computeLuminance`).
abstract final class ColorContrast {
  /// Ratio de contraste WCAG entre [a] et [b], dans l'intervalle `[1.0, 21.0]`.
  ///
  /// `1.0` = couleurs identiques, `21.0` = noir pur sur blanc pur.
  static double ratio(Color a, Color b) {
    final la = a.computeLuminance();
    final lb = b.computeLuminance();
    final lighter = math.max(la, lb);
    final darker = math.min(la, lb);
    return (lighter + 0.05) / (darker + 0.05);
  }

  /// `true` ssi le contraste entre [foreground] et [background] satisfait le
  /// seuil AA pour le texte normal (≥ 4.5:1, R19.6).
  static bool meetsAA(Color foreground, Color background) =>
      ratio(foreground, background) >= AppAccessibility.minContrastRatio;
}
