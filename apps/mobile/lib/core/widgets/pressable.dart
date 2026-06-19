import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Enveloppe interactive qui applique un effet de légère pression (scale-down)
/// fluide lors d'un appui, conformément aux micro-interactions de la charte.
///
/// S'utilise autour de n'importe quel widget cliquable (cartes, boutons
/// personnalisés, tuiles) pour un retour tactile doux et cohérent.
class Pressable extends StatefulWidget {
  const Pressable({
    required this.child,
    required this.onTap,
    this.pressedScale = 0.96,
    this.borderRadius = AppRadii.card,
    super.key,
  });

  final Widget child;
  final VoidCallback? onTap;
  final double pressedScale;
  final BorderRadius borderRadius;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (widget.onTap == null) return;
    setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) => _setPressed(true),
      onTapUp: (_) => _setPressed(false),
      onTapCancel: () => _setPressed(false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _pressed ? widget.pressedScale : 1,
        duration: AppDurations.fast,
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}
