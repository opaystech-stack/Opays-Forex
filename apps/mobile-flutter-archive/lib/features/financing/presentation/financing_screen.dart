import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/score_gauge.dart';
import '../../../domain/money.dart';
import '../data/financing_repository.dart';
import '../domain/credit_score.dart';

final financingRepositoryProvider = Provider<FinancingRepository>(
  (ref) => FinancingRepository(ref.watch(apiClientProvider)),
);

/// Score de crédit courant du tenant (auto-dérivé côté backend).
final creditScoreProvider = FutureProvider<CreditScore>(
  (ref) => ref.watch(financingRepositoryProvider).fetchScore(),
);

/// Écran « Financement » : score IA explicable (jauge circulaire animée) +
/// demande de micro-crédit. Aligné sur la charte « ultra-propre, moderne ».
class FinancingScreen extends ConsumerStatefulWidget {
  const FinancingScreen({super.key});

  @override
  ConsumerState<FinancingScreen> createState() => _FinancingScreenState();
}

class _FinancingScreenState extends ConsumerState<FinancingScreen> {
  final _formKey = GlobalKey<FormState>();
  final _amountController = TextEditingController();
  bool _submitting = false;
  LoanApplication? _decision;

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _submit(Currency currency) async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _submitting = true);
    // Montant saisi en unités majeures → conversion en unités mineures.
    final major = double.parse(_amountController.text.replaceAll(',', '.'));
    final factor = minorUnitDigits(currency) == 0 ? 1 : 100;
    final amountMinor = (major * factor).round();
    try {
      final decision = await ref.read(financingRepositoryProvider).requestLoan(
            requestedAmountMinor: amountMinor,
            currency: currency,
          );
      if (mounted) setState(() => _decision = decision);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scoreAsync = ref.watch(creditScoreProvider);
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Financement')),
      body: scoreAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Erreur de chargement: $e')),
        data: (score) => ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            _ScoreCard(score: score),
            const SizedBox(height: AppSpacing.lg),
            Text('Demande de micro-crédit', style: text.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    controller: _amountController,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: 'Montant souhaité '
                          '(${currencyCode(score.currency)})',
                      prefixIcon: const Icon(Icons.payments_rounded),
                    ),
                    validator: (v) {
                      final value = double.tryParse(
                        (v ?? '').replaceAll(',', '.'),
                      );
                      if (value == null || value <= 0) {
                        return 'Saisissez un montant valide';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: AppSpacing.md),
                  FilledButton(
                    onPressed:
                        _submitting ? null : () => _submit(score.currency),
                    child: _submitting
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text('Envoyer la demande'),
                  ),
                ],
              ),
            ),
            if (_decision != null) ...[
              const SizedBox(height: AppSpacing.md),
              _DecisionCard(application: _decision!),
            ],
          ],
        ),
      ),
    );
  }
}

class _ScoreCard extends StatelessWidget {
  const _ScoreCard({required this.score});

  final CreditScore score;

  Color get _gradeColor {
    switch (score.riskBand) {
      case RiskBand.low:
        return DesignTokens.success;
      case RiskBand.medium:
        return DesignTokens.accent;
      case RiskBand.high:
        return DesignTokens.danger;
    }
  }

  String get _riskLabel {
    switch (score.riskBand) {
      case RiskBand.low:
        return 'Risque faible';
      case RiskBand.medium:
        return 'Risque modéré';
      case RiskBand.high:
        return 'Risque élevé';
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Score IA', style: text.titleMedium),
              _GradeBadge(grade: score.grade, color: _gradeColor),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          // Jauge circulaire moderne animée à l'affichage.
          Center(
            child: ScoreGauge(
              value: score.score / 1000,
              centerLabel: '${score.score}',
              caption: 'sur 1000',
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Center(
            child: Text(
              _riskLabel,
              style: text.titleMedium?.copyWith(
                color: _gradeColor,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          _InfoRow(
            icon: Icons.account_balance_wallet_rounded,
            label: 'Plafond',
            value: formatMoney(score.maxLoanMinor, score.currency),
          ),
          _InfoRow(
            icon: Icons.event_rounded,
            label: 'Durée recommandée',
            value: '${score.recommendedTermDays} jours',
          ),
          const Divider(),
          Text('Facteurs explicables', style: text.titleSmall),
          const SizedBox(height: AppSpacing.sm),
          ...score.factors.map((f) => _FactorBar(factor: f)),
        ],
      ),
    );
  }
}

class _GradeBadge extends StatelessWidget {
  const _GradeBadge({required this.grade, required this.color});

  final String grade;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppRadii.pill),
      ),
      child: Text(
        'Grade $grade',
        style: TextStyle(color: color, fontWeight: FontWeight.w700),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Row(
        children: [
          Icon(icon, size: 20, color: DesignTokens.textSecondary),
          const SizedBox(width: AppSpacing.sm),
          Expanded(child: Text(label, style: text.bodyMedium)),
          Text(
            value,
            style: text.titleMedium?.copyWith(color: DesignTokens.textPrimary),
          ),
        ],
      ),
    );
  }
}

class _FactorBar extends StatelessWidget {
  const _FactorBar({required this.factor});

  final CreditFactor factor;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  factor.name,
                  style: text.bodyMedium?.copyWith(
                    color: DesignTokens.textPrimary,
                  ),
                ),
              ),
              Text(
                'poids ${(factor.impact * 100).round()}%',
                style: text.bodySmall,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadii.pill),
            child: TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: factor.value.clamp(0.0, 1.0)),
              duration: AppDurations.slow,
              curve: Curves.easeOutCubic,
              builder: (context, value, _) => LinearProgressIndicator(
                value: value,
                minHeight: 8,
                backgroundColor: DesignTokens.surfaceMuted,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _DecisionCard extends StatelessWidget {
  const _DecisionCard({required this.application});

  final LoanApplication application;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final approved = application.status == LoanStatus.approved;
    final color = approved ? DesignTokens.success : DesignTokens.danger;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      color: color.withValues(alpha: 0.08),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                approved ? Icons.check_circle_rounded : Icons.cancel_rounded,
                color: color,
              ),
              const SizedBox(width: AppSpacing.sm),
              Text(
                approved ? 'Demande approuvée' : 'Demande refusée',
                style: text.titleMedium?.copyWith(color: color),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _InfoRow(
            icon: Icons.request_quote_rounded,
            label: 'Montant demandé',
            value: formatMoney(
              application.requestedAmountMinor,
              application.currency,
            ),
          ),
          _InfoRow(
            icon: Icons.account_balance_wallet_rounded,
            label: 'Plafond accordé',
            value: formatMoney(application.maxLoanMinor, application.currency),
          ),
          _InfoRow(
            icon: Icons.event_rounded,
            label: 'Durée',
            value: '${application.recommendedTermDays} jours',
          ),
        ],
      ),
    );
  }
}
