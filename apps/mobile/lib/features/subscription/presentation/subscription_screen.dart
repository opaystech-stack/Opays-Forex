import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../data/subscription_repository.dart';
import '../domain/subscription.dart';

final subscriptionRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref.watch(apiClientProvider)),
);

/// Abonnement courant du tenant — `GET /subscription`.
final subscriptionOverviewProvider = FutureProvider<SubscriptionOverview>(
  (ref) => ref.watch(subscriptionRepositoryProvider).fetchOverview(),
);

String _quota(int value) => value == -1 ? 'Illimité' : value.toString();

/// Écran « Abonnement » : plan courant, usage vs quotas, fonctionnalités
/// incluses. Aligné sur la charte (cartes blanches arrondies, ombres douces,
/// jauges d'usage animées).
class SubscriptionScreen extends ConsumerWidget {
  const SubscriptionScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(subscriptionOverviewProvider);
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Abonnement')),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Erreur de chargement: $e')),
        data: (overview) => ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            _PlanCard(overview: overview),
            const SizedBox(height: AppSpacing.lg),
            Text('Fonctionnalités', style: text.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            AppCard(
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
              child: Column(
                children: [
                  for (final key in kAllFeatureKeys)
                    _FeatureRow(
                      label: kFeatureLabels[key] ?? key,
                      enabled: overview.plan.includes(key),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({required this.overview});

  final SubscriptionOverview overview;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final plan = overview.plan;
    final currency = currencyFromCode(plan.currency);
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text('Plan ${plan.name}', style: text.titleLarge),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: AppColors.accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(AppRadii.pill),
                ),
                child: Text(
                  plan.code,
                  style: const TextStyle(
                    color: AppColors.accent,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          if (overview.suspended) ...[
            const SizedBox(height: AppSpacing.sm),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.md,
                vertical: AppSpacing.sm,
              ),
              decoration: BoxDecoration(
                color: AppColors.danger.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(AppRadii.sm),
              ),
              child: Row(
                children: [
                  const Icon(Icons.pause_circle_rounded,
                      color: AppColors.danger, size: 20),
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    'Compte suspendu',
                    style: text.bodyMedium?.copyWith(
                      color: AppColors.danger,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                formatMoney(plan.priceMonthlyMinor, currency),
                style: text.headlineMedium?.copyWith(
                  color: AppColors.accent,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(width: AppSpacing.xs),
              Text('/ mois', style: text.bodyMedium),
            ],
          ),
          const Divider(),
          _QuotaUsage(
            label: 'Boutiques',
            used: overview.storesUsed,
            max: plan.maxStores,
          ),
          const SizedBox(height: AppSpacing.md),
          _QuotaUsage(
            label: 'Utilisateurs',
            used: overview.usersUsed,
            max: plan.maxUsers,
          ),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              const Icon(Icons.vpn_key_rounded,
                  size: 18, color: AppColors.textSecondary),
              const SizedBox(width: AppSpacing.sm),
              Expanded(child: Text("Clés d'API", style: text.bodyMedium)),
              Text(
                _quota(plan.maxApiKeys),
                style: text.titleMedium?.copyWith(
                  color: AppColors.textPrimary,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Ligne d'usage de quota avec barre de progression animée.
///
/// Un quota de `-1` représente l'illimité (barre pleine, teinte douce).
class _QuotaUsage extends StatelessWidget {
  const _QuotaUsage({
    required this.label,
    required this.used,
    required this.max,
  });

  final String label;
  final int used;
  final int max;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final unlimited = max == -1;
    final ratio = unlimited || max == 0
        ? (unlimited ? 1.0 : 0.0)
        : (used / max).clamp(0.0, 1.0);
    final atLimit = !unlimited && max > 0 && used >= max;
    final barColor = atLimit ? AppColors.danger : AppColors.accent;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: text.bodyMedium),
            Text(
              '$used / ${_quota(max)}',
              style: text.titleMedium?.copyWith(
                color: AppColors.textPrimary,
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        ClipRRect(
          borderRadius: BorderRadius.circular(AppRadii.pill),
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: ratio),
            duration: AppDurations.slow,
            curve: Curves.easeOutCubic,
            builder: (context, value, _) => LinearProgressIndicator(
              value: unlimited ? null : value,
              minHeight: 8,
              backgroundColor: AppColors.surfaceMuted,
              color: unlimited ? AppColors.success : barColor,
            ),
          ),
        ),
      ],
    );
  }
}

class _FeatureRow extends StatelessWidget {
  const _FeatureRow({required this.label, required this.enabled});

  final String label;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      child: Row(
        children: [
          Icon(
            enabled
                ? Icons.check_circle_rounded
                : Icons.remove_circle_outline_rounded,
            color: enabled ? AppColors.success : AppColors.textSecondary,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Text(
              label,
              style: text.bodyMedium?.copyWith(
                color: enabled
                    ? AppColors.textPrimary
                    : AppColors.textSecondary,
                decoration: enabled ? null : TextDecoration.lineThrough,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
