import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Affiche une boîte de dialogue avec une transition fluide d'apparition
/// (zoom progressif + fondu), conforme aux micro-interactions de la charte.
///
/// Le contenu [builder] est centré dans une carte blanche aux coins arrondis
/// (16 px). Retourne la valeur éventuellement passée à `Navigator.pop`.
Future<T?> showAnimatedDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
  EdgeInsets insetPadding =
      const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: 24),
}) {
  return showGeneralDialog<T>(
    context: context,
    barrierDismissible: barrierDismissible,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: const Color(0x66032B5B),
    transitionDuration: AppDurations.medium,
    pageBuilder: (context, _, __) => const SizedBox.shrink(),
    transitionBuilder: (context, animation, _, __) {
      final curved = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutBack,
        reverseCurve: Curves.easeInCubic,
      );
      return FadeTransition(
        opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
        child: ScaleTransition(
          scale: Tween<double>(begin: 0.85, end: 1).animate(curved),
          child: Center(
            child: Padding(
              padding: insetPadding,
              child: Material(
                color: Colors.transparent,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 440),
                  child: Container(
                    decoration: BoxDecoration(
                      color: DesignTokens.surface,
                      borderRadius: AppRadii.card,
                      boxShadow: AppShadows.soft,
                    ),
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: builder(context),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    },
  );
}
