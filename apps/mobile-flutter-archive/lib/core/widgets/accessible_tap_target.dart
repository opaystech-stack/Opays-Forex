import 'package:flutter/material.dart';

import '../theme/app_accessibility.dart';

/// Enveloppe réutilisable garantissant les règles transversales d'accessibilité
/// pour un élément interactif (R19.5, R19.7).
///
/// Deux garanties combinées :
///  * **Cible tactile ≥ 48×48 dp (R19.5)** — l'enfant est centré dans une zone
///    d'au moins [minSize] dp de côté, même si son rendu visuel est plus petit ;
///  * **Sémantique en français (R19.7)** — un [semanticLabel] (toujours en
///    français) est exposé aux lecteurs d'écran et la zone est annoncée comme
///    bouton lorsqu'elle est cliquable.
///
/// À privilégier autour des petites icônes, puces ou indicateurs cliquables dont
/// la taille intrinsèque pourrait passer sous le seuil tactile. Pour les boutons
/// standard (`FilledButton`, `OutlinedButton`, `IconButton`), le seuil est déjà
/// garanti par `AppTheme` ; ce widget couvre les cas personnalisés.
class AccessibleTapTarget extends StatelessWidget {
  const AccessibleTapTarget({
    required this.child,
    this.onTap,
    this.semanticLabel,
    this.minSize = AppAccessibility.minTouchTargetDp,
    this.behavior = HitTestBehavior.opaque,
    super.key,
  });

  /// Contenu visuel (souvent plus petit que la cible tactile).
  final Widget child;

  /// Action déclenchée à l'appui. Si `null`, la zone n'est pas interactive et
  /// n'est pas annoncée comme bouton.
  final VoidCallback? onTap;

  /// Étiquette sémantique **en français** lue par les technologies d'assistance.
  final String? semanticLabel;

  /// Dimension minimale (largeur et hauteur) de la cible tactile, en dp.
  final double minSize;

  /// Comportement de hit-test de la zone tactile.
  final HitTestBehavior behavior;

  @override
  Widget build(BuildContext context) {
    Widget content = ConstrainedBox(
      constraints: BoxConstraints(minWidth: minSize, minHeight: minSize),
      child: Center(
        widthFactor: 1,
        heightFactor: 1,
        child: child,
      ),
    );

    if (onTap != null) {
      content = GestureDetector(
        behavior: behavior,
        onTap: onTap,
        child: content,
      );
    }

    return Semantics(
      container: true,
      button: onTap != null,
      label: semanticLabel,
      child: content,
    );
  }
}
