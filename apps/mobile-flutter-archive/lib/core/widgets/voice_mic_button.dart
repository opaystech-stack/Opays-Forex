import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Grand bouton micro circulaire avec animation d'ondes sonores pulsantes.
///
/// Lorsque [listening] est vrai, des anneaux concentriques se propagent autour
/// du bouton et une légère pulsation anime le disque central, signalant que
/// l'application écoute. Le bouton respecte une cible tactile généreuse
/// (≥ 96 dp) conforme aux exigences voice-first.
class VoiceMicButton extends StatefulWidget {
  const VoiceMicButton({
    required this.listening,
    required this.onTap,
    this.size = 132,
    this.label = 'Parler pour vendre',
    super.key,
  });

  final bool listening;
  final VoidCallback onTap;
  final double size;
  final String label;

  @override
  State<VoiceMicButton> createState() => _VoiceMicButtonState();
}

class _VoiceMicButtonState extends State<VoiceMicButton>
    with TickerProviderStateMixin {
  late final AnimationController _waveController;
  late final AnimationController _pulseController;
  bool _pressed = false;

  @override
  void initState() {
    super.initState();
    _waveController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1800),
    );
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );
    _syncAnimations();
  }

  @override
  void didUpdateWidget(covariant VoiceMicButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.listening != widget.listening) {
      _syncAnimations();
    }
  }

  void _syncAnimations() {
    if (widget.listening) {
      _waveController.repeat();
      _pulseController.repeat(reverse: true);
    } else {
      _waveController
        ..stop()
        ..reset();
      _pulseController
        ..stop()
        ..value = 0;
    }
  }

  @override
  void dispose() {
    _waveController.dispose();
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Réserve de l'espace autour du disque pour la propagation des ondes.
    final canvasSize = widget.size * 1.9;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        GestureDetector(
          onTapDown: (_) => setState(() => _pressed = true),
          onTapUp: (_) => setState(() => _pressed = false),
          onTapCancel: () => setState(() => _pressed = false),
          onTap: widget.onTap,
          child: SizedBox(
            width: canvasSize,
            height: canvasSize,
            child: AnimatedBuilder(
              animation: Listenable.merge([_waveController, _pulseController]),
              builder: (context, _) {
                final pulse = widget.listening
                    ? 1 + 0.05 * math.sin(_pulseController.value * math.pi)
                    : 1.0;
                return CustomPaint(
                  painter: _WavePainter(
                    progress: _waveController.value,
                    listening: widget.listening,
                  ),
                  child: Center(
                    child: AnimatedScale(
                      scale: (_pressed ? 0.94 : 1) * pulse,
                      duration: AppDurations.fast,
                      curve: Curves.easeOut,
                      child: Container(
                        width: widget.size,
                        height: widget.size,
                        decoration: const BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: DesignTokens.accentGradient,
                          boxShadow: [
                            BoxShadow(
                              color: Color(0x3300B4D8),
                              blurRadius: 28,
                              offset: Offset(0, 10),
                            ),
                          ],
                        ),
                        child: Icon(
                          widget.listening ? Icons.graphic_eq : Icons.mic,
                          color: Colors.white,
                          size: widget.size * 0.42,
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        Text(
          widget.listening ? 'À l\'écoute…' : widget.label,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                color: widget.listening
                    ? DesignTokens.accent
                    : DesignTokens.textPrimary,
              ),
        ),
      ],
    );
  }
}

/// Peint les anneaux d'ondes sonores qui se propagent depuis le centre.
class _WavePainter extends CustomPainter {
  _WavePainter({required this.progress, required this.listening});

  final double progress;
  final bool listening;

  @override
  void paint(Canvas canvas, Size size) {
    if (!listening) return;
    final center = size.center(Offset.zero);
    final baseRadius = size.width * 0.28;
    final maxRadius = size.width * 0.5;

    const ringCount = 3;
    for (var i = 0; i < ringCount; i++) {
      // Décale chaque anneau dans le temps pour un effet de propagation continu.
      final t = (progress + i / ringCount) % 1.0;
      final radius = baseRadius + (maxRadius - baseRadius) * t;
      final opacity = (1 - t) * 0.35;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5
        ..color = DesignTokens.accent.withValues(alpha: opacity);
      canvas.drawCircle(center, radius, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _WavePainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.listening != listening;
}
