import 'package:flutter/material.dart';

import '../../../core/theme/voice_first_theme.dart';

/// ListeningIndicator — indicateur visuel **d'écoute en cours** affiché pendant
/// que le Module_Capture_Vocale est actif (Requirement 1.6).
///
/// > Coexistence : composant **neuf** de la spec `mobile-voice-first-ui`,
/// > distinct des widgets de la mobile-merchant-suite. Il s'appuie exclusivement
/// > sur la charte teal [VoiceFirstColors] / [VoiceFirstDimensions] (Requirement
/// > 8) et n'introduit aucune dépendance réseau (offline-first).
///
/// Visuellement : des ondes concentriques pulsées en teal accent autour d'une
/// icône de micro, surmontées d'un libellé français « Écoute en cours… ». Le
/// rendu est purement local et animé sur l'appareil ; aucun chargement réseau
/// bloquant n'est affiché (R2.4).
class ListeningIndicator extends StatefulWidget {
  /// Construit l'indicateur d'écoute.
  ///
  /// [size] est le diamètre logique (dp) de la zone d'ondes ; il vaut par
  /// défaut le côté du Bouton_Micro géant ([VoiceFirstDimensions.micButtonDp])
  /// pour rester cohérent avec l'action principale.
  const ListeningIndicator({
    super.key,
    this.size = VoiceFirstDimensions.micButtonDp,
    this.label = 'Écoute en cours…',
  });

  /// Diamètre logique (dp) de la zone d'ondes pulsées.
  final double size;

  /// Libellé d'état en français affiché sous les ondes (R8.4).
  final String label;

  @override
  State<ListeningIndicator> createState() => _ListeningIndicatorState();
}

class _ListeningIndicatorState extends State<ListeningIndicator>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      key: const Key('listening_indicator'),
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          width: widget.size,
          height: widget.size,
          child: AnimatedBuilder(
            animation: _controller,
            builder: (context, child) {
              return CustomPaint(
                painter: _PulsePainter(progress: _controller.value),
                child: child,
              );
            },
            child: Center(
              child: Icon(
                Icons.mic_rounded,
                size: widget.size * 0.4,
                color: DesignTokens.voiceAccent,
                semanticLabel: 'Micro actif',
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          widget.label,
          textAlign: TextAlign.center,
          style: const TextStyle(
            color: DesignTokens.onVoicePrimaryMuted,
            fontSize: 16,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}

/// Peintre des ondes concentriques pulsées (teal accent) de l'indicateur
/// d'écoute. [progress] ∈ [0, 1] est la phase d'animation courante.
class _PulsePainter extends CustomPainter {
  const _PulsePainter({required this.progress});

  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final maxRadius = size.shortestSide / 2;

    // Deux ondes déphasées pour un effet de pulsation continu.
    for (var i = 0; i < 2; i++) {
      final wave = (progress + i * 0.5) % 1.0;
      final radius = maxRadius * wave;
      final opacity = (1.0 - wave).clamp(0.0, 1.0) * 0.5;
      final paint = Paint()
        ..style = PaintingStyle.fill
        ..color = DesignTokens.voiceAccent.withValues(alpha: opacity);
      canvas.drawCircle(center, radius, paint);
    }

    // Pastille centrale pleine, support de l'icône micro.
    final core = Paint()
      ..style = PaintingStyle.fill
      ..color = DesignTokens.voiceAccent.withValues(alpha: 0.18);
    canvas.drawCircle(center, maxRadius * 0.45, core);
  }

  @override
  bool shouldRepaint(_PulsePainter oldDelegate) =>
      oldDelegate.progress != progress;
}
