import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Carte blanche aux coins arrondis (16 px) avec ombre légère et douce.
///
/// Brique de base de la charte OpaysBiz : remplace `Card` pour garantir un
/// rendu homogène (rayon, ombre, fond) sur tous les écrans.
class AppCard extends StatelessWidget {
  const AppCard({
    required this.child,
    this.padding = const EdgeInsets.all(AppSpacing.md),
    this.color,
    this.onTap,
    this.borderRadius = AppRadii.card,
    this.shadows = AppShadows.soft,
    super.key,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final VoidCallback? onTap;
  final BorderRadius borderRadius;
  final List<BoxShadow> shadows;

  @override
  Widget build(BuildContext context) {
    final content = AnimatedContainer(
      duration: AppDurations.fast,
      curve: Curves.easeOut,
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? DesignTokens.surface,
        borderRadius: borderRadius,
        boxShadow: shadows,
      ),
      child: child,
    );

    if (onTap == null) return content;

    return Material(
      color: Colors.transparent,
      borderRadius: borderRadius,
      child: InkWell(
        onTap: onTap,
        borderRadius: borderRadius,
        splashColor: DesignTokens.accent.withValues(alpha: 0.08),
        highlightColor: DesignTokens.accent.withValues(alpha: 0.04),
        child: content,
      ),
    );
  }
}
