import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../data/subscription_repository.dart';
import '../domain/premium_gate.dart';
import '../domain/subscription.dart';

final subscriptionRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref.watch(apiClientProvider)),
);

/// Abonnement courant du tenant — `GET /subscription`.
final subscriptionOverviewProvider = FutureProvider<SubscriptionOverview>(
  (ref) => ref.watch(subscriptionRepositoryProvider).current(),
);

/// Catalogue des plans disponibles — `GET /subscription/plans` (R8.2).
final subscriptionPlansProvider = FutureProvider<List<PlanDefinition>>(
  (ref) => ref.watch(subscriptionRepositoryProvider).plans(),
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
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
              child: Column(
                children: [
                  for (final key in kAllFeatureKeys)
                    _FeatureRow(
                      label: kFeatureLabels[key] ?? key,
                      // R8.3 : verrouillée ssi non incluse dans le plan courant.
                      status: PremiumGate.evaluate(overview.plan, key),
                      // R8.3 : la Fonction_Premium reste tactile. R8.4 : son
                      // effleurement déclenche l'invite de mise à niveau.
                      onTap: () => _onFeatureTap(
                        context,
                        ref,
                        PremiumGate.evaluate(overview.plan, key),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Gère l'effleurement d'une fonctionnalité (R8.3, R8.4).
  ///
  /// Une fonctionnalité verrouillée ouvre l'invite de mise à niveau ; une
  /// fonctionnalité déjà incluse confirme simplement sa disponibilité.
  void _onFeatureTap(
    BuildContext context,
    WidgetRef ref,
    PremiumFeatureStatus status,
  ) {
    final label = kFeatureLabels[status.featureKey] ?? status.featureKey;
    if (status.triggersUpgradePrompt) {
      showUpgradePrompt(context, featureKey: status.featureKey, label: label);
    } else {
      ScaffoldMessenger.of(context)
        ..clearSnackBars()
        ..showSnackBar(
          SnackBar(content: Text('« $label » est incluse dans votre plan.')),
        );
    }
  }
}

/// Affiche l'invite de mise à niveau pour une [featureKey] verrouillée (R8.4).
///
/// Présente les plans incluant la fonctionnalité et permet de confirmer un
/// changement via `POST /subscription/change` (R8.5).
Future<void> showUpgradePrompt(
  BuildContext context, {
  required String featureKey,
  required String label,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: DesignTokens.background,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadii.lg)),
    ),
    builder: (_) => _UpgradeSheet(featureKey: featureKey, label: label),
  );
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
                  color: DesignTokens.accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(AppRadii.pill),
                ),
                child: Text(
                  plan.code,
                  style: const TextStyle(
                    // R19.6 : marine sur pastille teintée (le turquoise en
                    // texte échoue au seuil 4.5:1).
                    color: DesignTokens.textPrimary,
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
                color: DesignTokens.danger.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(AppRadii.sm),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.pause_circle_rounded,
                    color: DesignTokens.danger,
                    size: 20,
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    'Compte suspendu',
                    style: text.bodyMedium?.copyWith(
                      color: DesignTokens.danger,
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
                // R19.6 : prix en marine (contraste AA) ; turquoise réservé aux
                // aplats/icônes.
                style: text.headlineMedium?.copyWith(
                  color: DesignTokens.textPrimary,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(width: AppSpacing.xs),
              Text('/ mois', style: text.bodyMedium),
            ],
          ),
          const Divider(),
          // Limites d'usage atteintes vs quotas du plan courant (R8.6).
          for (final usage in overview.quotaUsages) ...[
            _QuotaUsage(
              label: usage.label,
              used: usage.used,
              max: usage.limit,
            ),
            if (usage != overview.quotaUsages.last)
              const SizedBox(height: AppSpacing.md),
          ],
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
    final barColor = atLimit ? DesignTokens.danger : DesignTokens.accent;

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
                color: DesignTokens.textPrimary,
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
              backgroundColor: DesignTokens.surfaceMuted,
              color: unlimited ? DesignTokens.success : barColor,
            ),
          ),
        ),
      ],
    );
  }
}

class _FeatureRow extends StatelessWidget {
  const _FeatureRow({
    required this.label,
    required this.status,
    required this.onTap,
  });

  final String label;
  final PremiumFeatureStatus status;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final locked = status.locked;
    // R8.3 : fonction verrouillée → grisée + cadenas ; incluse → coche turquoise.
    final icon = locked ? Icons.lock_rounded : Icons.check_circle_rounded;
    final iconColor = locked ? DesignTokens.textSecondary : DesignTokens.success;
    final labelColor = locked ? DesignTokens.textSecondary : DesignTokens.textPrimary;

    return Semantics(
      button: true,
      // Indique l'état verrouillé aux lecteurs d'écran (accessibilité).
      label: locked
          ? '$label, verrouillé. Toucher pour mettre à niveau.'
          : '$label, inclus.',
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          // R19.5 : cible tactile d'au moins 48 dp de hauteur.
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.sm,
            ),
            child: Row(
              children: [
                Icon(icon, color: iconColor, size: 20),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(
                    label,
                    style: text.bodyMedium?.copyWith(
                      color: labelColor,
                      decoration: locked ? TextDecoration.lineThrough : null,
                    ),
                  ),
                ),
                if (locked)
                  const Icon(
                    Icons.chevron_right_rounded,
                    color: DesignTokens.textSecondary,
                    size: 20,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Feuille modale « Mise à niveau » (R8.4, R8.5).
///
/// Présente les plans incluant la [featureKey] verrouillée et transmet le
/// changement choisi à `POST /subscription/change`. Le plan mis à jour est
/// rafraîchi à la fermeture (invalidation des providers d'abonnement).
class _UpgradeSheet extends ConsumerStatefulWidget {
  const _UpgradeSheet({required this.featureKey, required this.label});

  final String featureKey;
  final String label;

  @override
  ConsumerState<_UpgradeSheet> createState() => _UpgradeSheetState();
}

class _UpgradeSheetState extends ConsumerState<_UpgradeSheet> {
  String? _submittingPlan;

  Future<void> _changePlan(String planCode) async {
    if (_submittingPlan != null) return;
    setState(() => _submittingPlan = planCode);
    final messenger = ScaffoldMessenger.of(context);
    try {
      // R8.5 : transmettre la demande à `POST /subscription/change`.
      final updated =
          await ref.read(subscriptionRepositoryProvider).change(planCode);
      // R8.5 : afficher le plan mis à jour (rafraîchissement des aperçus).
      ref
        ..invalidate(subscriptionOverviewProvider)
        ..invalidate(subscriptionPlansProvider);
      if (!mounted) return;
      Navigator.of(context).pop();
      messenger
        ..clearSnackBars()
        ..showSnackBar(
          SnackBar(content: Text('Plan mis à jour : ${updated.plan.name}.')),
        );
    } on Exception {
      if (!mounted) return;
      setState(() => _submittingPlan = null);
      messenger
        ..clearSnackBars()
        ..showSnackBar(
          const SnackBar(
            content: Text('Échec du changement de plan. Réessayez.'),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final plansAsync = ref.watch(subscriptionPlansProvider);
    final currentPlanCode =
        ref.watch(subscriptionOverviewProvider).valueOrNull?.planCode;

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.lg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: DesignTokens.border,
                  borderRadius: BorderRadius.circular(AppRadii.pill),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: [
                const Icon(
                  Icons.lock_open_rounded,
                  color: DesignTokens.accent,
                  size: 24,
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    'Débloquer « ${widget.label} »',
                    style: text.titleLarge,
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Cette fonctionnalité nécessite une mise à niveau. Choisissez un '
              "plan qui l'inclut :",
              style: text.bodyMedium,
            ),
            const SizedBox(height: AppSpacing.md),
            plansAsync.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(AppSpacing.lg),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (e, _) => Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: Text(
                  'Erreur de chargement des plans : $e',
                  style: text.bodyMedium,
                ),
              ),
              data: (plans) {
                // Plans incluant la fonctionnalité, hors plan courant, triés
                // par prix croissant (mise à niveau la plus accessible d'abord).
                final eligible = plans
                    .where((p) => p.includes(widget.featureKey))
                    .where((p) => p.code != currentPlanCode)
                    .toList()
                  ..sort(
                    (a, b) =>
                        a.priceMonthlyMinor.compareTo(b.priceMonthlyMinor),
                  );
                if (eligible.isEmpty) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                    child: Text(
                      'Aucun plan supérieur disponible pour cette '
                      'fonctionnalité.',
                      style: text.bodyMedium,
                    ),
                  );
                }
                return Column(
                  children: [
                    for (final plan in eligible)
                      Padding(
                        padding:
                            const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: _PlanOption(
                          plan: plan,
                          submitting: _submittingPlan == plan.code,
                          disabled: _submittingPlan != null,
                          onSelect: () => _changePlan(plan.code),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

/// Option de plan dans l'invite de mise à niveau (nom, prix, action).
class _PlanOption extends StatelessWidget {
  const _PlanOption({
    required this.plan,
    required this.submitting,
    required this.disabled,
    required this.onSelect,
  });

  final PlanDefinition plan;
  final bool submitting;
  final bool disabled;
  final VoidCallback onSelect;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final currency = currencyFromCode(plan.currency);
    return AppCard(
      color: DesignTokens.surfaceMuted,
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Plan ${plan.name}',
                  style: text.titleMedium?.copyWith(
                    color: DesignTokens.textPrimary,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  '${formatMoney(plan.priceMonthlyMinor, currency)} / mois',
                  style: text.bodyMedium,
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          FilledButton(
            onPressed: disabled ? null : onSelect,
            child: submitting
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Choisir'),
          ),
        ],
      ),
    );
  }
}
