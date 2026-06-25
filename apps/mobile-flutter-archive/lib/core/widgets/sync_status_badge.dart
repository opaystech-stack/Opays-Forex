import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../sync/sync_status.dart';
import '../sync/sync_status_controller.dart';
import '../theme/app_theme.dart';

/// Badge de statut de synchronisation : **pastille colorée + libellé** (R17.3).
///
/// Conforme à la charte Figma (composant « Badge de statut sync », affiché en
/// haut de l'écran d'accueil) : point vert « À jour », point orange « N en
/// attente », point bleu « Synchronisation… », point gris « Hors ligne ».
///
/// Le badge est strictement **non bloquant** : il informe sans jamais empêcher
/// une action ni afficher « connexion requise ».
class SyncStatusBadge extends ConsumerWidget {
  const SyncStatusBadge({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(syncStatusControllerProvider);
    return _SyncStatusBadgeView(status: status);
  }
}

/// Couleur orange « en attente » (état sémantique dérivé de la charte, non
/// présent dans [AppColors] qui ne définit que succès/erreur).
const Color _pendingAmber = Color(0xFFE8A23D);

/// Vue sans dépendance Riverpod (réutilisable et testable directement).
class _SyncStatusBadgeView extends StatelessWidget {
  const _SyncStatusBadgeView({required this.status});

  final SyncStatusState status;

  Color get _dotColor {
    switch (status.kind) {
      case SyncStatusKind.upToDate:
        return DesignTokens.success;
      case SyncStatusKind.pending:
        return _pendingAmber;
      case SyncStatusKind.syncing:
        return DesignTokens.accentBlue;
      case SyncStatusKind.offline:
        return DesignTokens.textSecondary;
    }
  }

  @override
  Widget build(BuildContext context) {
    final color = _dotColor;
    return Semantics(
      container: true,
      label: 'Statut de synchronisation : ${status.label}',
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.sm + AppSpacing.xs,
          vertical: AppSpacing.xs + 2,
        ),
        decoration: BoxDecoration(
          color: DesignTokens.surfaceMuted,
          borderRadius: AppRadii.card,
          border: Border.all(color: DesignTokens.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            _StatusDot(color: color, animate: status.syncing),
            const SizedBox(width: AppSpacing.sm),
            Text(
              status.label,
              style: const TextStyle(
                color: DesignTokens.textPrimary,
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
            if (status.hasReviews) ...[
              const SizedBox(width: AppSpacing.sm),
              _ReviewChip(label: status.reviewLabel!),
            ],
          ],
        ),
      ),
    );
  }
}

/// Puce non bloquante signalant des conflits de synchronisation à vérifier
/// (ajustements de stock, crédits). Purement informative — n'interrompt jamais
/// un parcours métier (R17.5, R17.6).
class _ReviewChip extends StatelessWidget {
  const _ReviewChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: _pendingAmber.withValues(alpha: 0.16),
        borderRadius: AppRadii.card,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.flag_outlined, size: 13, color: _pendingAmber),
          const SizedBox(width: AppSpacing.xs),
          Text(
            label,
            style: const TextStyle(
              color: _pendingAmber,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

/// Pastille de couleur, animée d'un léger battement pendant la synchronisation.
class _StatusDot extends StatefulWidget {
  const _StatusDot({required this.color, required this.animate});

  final Color color;
  final bool animate;

  @override
  State<_StatusDot> createState() => _StatusDotState();
}

class _StatusDotState extends State<_StatusDot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: AppDurations.slow,
    );
    if (widget.animate) {
      _controller.repeat(reverse: true);
    } else {
      _controller.value = 1;
    }
  }

  @override
  void didUpdateWidget(covariant _StatusDot oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.animate && !_controller.isAnimating) {
      _controller.repeat(reverse: true);
    } else if (!widget.animate && _controller.isAnimating) {
      _controller
        ..stop()
        ..value = 1;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dot = Container(
      width: 10,
      height: 10,
      decoration: BoxDecoration(
        color: widget.color,
        shape: BoxShape.circle,
      ),
    );
    if (!widget.animate) return dot;
    return FadeTransition(
      opacity: Tween<double>(begin: 0.4, end: 1).animate(_controller),
      child: dot,
    );
  }
}
