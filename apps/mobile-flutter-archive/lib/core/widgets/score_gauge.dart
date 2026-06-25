import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Jauge circulaire moderne (arc fin avec dégradé) animée à l'affichage.
///
/// Utilisée pour visualiser un score de crédit ou tout ratio dans `[0, 1]`.
/// L'arc se remplit progressivement de 0 à [value] au montage, et le libellé
/// central peut afficher la valeur réelle ([centerLabel]) et un sous-titre.
class ScoreGauge extends StatefulWidget {
  const ScoreGauge({
    required this.value,
    required this.centerLabel,
    this.caption,
    this.size = 180,
    this.strokeWidth = 14,
    super.key,
  });

  /// Progression normalisée dans `[0, 1]`.
  final double value;
  final String centerLabel;
  final String? caption;
  final double size;
  final double strokeWidth;

  @override
  State<ScoreGauge> createState() => _ScoreGaugeState();
}

class _ScoreGaugeState extends State<ScoreGauge>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late Animation<double> _animation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: AppDurations.slow,
    );
    _animation = _buildAnimation();
    _controller.forward();
  }

  Animation<double> _buildAnimation() {
    final target = widget.value.clamp(0.0, 1.0);
    return Tween<double>(begin: 0, end: target).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic),
    );
  }

  @override
  void didUpdateWidget(covariant ScoreGauge oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value) {
      _animation = _buildAnimation();
      _controller
        ..reset()
        ..forward();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(
        animation: _animation,
        builder: (context, _) {
          return CustomPaint(
            painter: _GaugePainter(
              progress: _animation.value,
              strokeWidth: widget.strokeWidth,
            ),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    widget.centerLabel,
                    style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: DesignTokens.textPrimary,
                        ),
                  ),
                  if (widget.caption != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      widget.caption!,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: DesignTokens.textSecondary,
                          ),
                    ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _GaugePainter extends CustomPainter {
  _GaugePainter({required this.progress, required this.strokeWidth});

  final double progress;
  final double strokeWidth;

  // Arc ouvert en bas (270°), façon jauge de tableau de bord.
  static const double _startAngle = math.pi * 0.75;
  static const double _sweepAngle = math.pi * 1.5;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final center = size.center(Offset.zero);
    final radius = (size.width - strokeWidth) / 2;
    final arcRect = Rect.fromCircle(center: center, radius: radius);

    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round
      ..color = DesignTokens.surfaceMuted;
    canvas.drawArc(arcRect, _startAngle, _sweepAngle, false, track);

    if (progress <= 0) return;

    final progressPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round
      ..shader = const SweepGradient(
        startAngle: _startAngle,
        endAngle: _startAngle + _sweepAngle,
        colors: [DesignTokens.accentBlue, DesignTokens.accent, DesignTokens.success],
      ).createShader(rect);
    canvas.drawArc(
      arcRect,
      _startAngle,
      _sweepAngle * progress,
      false,
      progressPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _GaugePainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.strokeWidth != strokeWidth;
}
