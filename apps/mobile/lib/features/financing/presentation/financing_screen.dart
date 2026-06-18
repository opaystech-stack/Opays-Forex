import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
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

/// Écran « Financement » : score IA explicable + demande de micro-crédit.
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
    return Scaffold(
      appBar: AppBar(title: const Text('Financement')),
      body: scoreAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Erreur de chargement: $e')),
        data: (score) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _ScoreCard(score: score),
            const SizedBox(height: 24),
            Text(
              'Demande de micro-crédit',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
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
                      border: const OutlineInputBorder(),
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
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed:
                        _submitting ? null : () => _submit(score.currency),
                    child: _submitting
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Envoyer la demande'),
                  ),
                ],
              ),
            ),
            if (_decision != null) ...[
              const SizedBox(height: 16),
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

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Score IA',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Chip(label: Text('Grade ${score.grade}')),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              '${score.score} / 1000',
              style: Theme.of(context).textTheme.displaySmall,
            ),
            const SizedBox(height: 4),
            LinearProgressIndicator(value: score.score / 1000),
            const SizedBox(height: 12),
            Text('Risque: ${score.riskBand.name}'),
            Text(
              'Plafond: ${formatMoney(score.maxLoanMinor, score.currency)}',
            ),
            Text('Durée recommandée: ${score.recommendedTermDays} jours'),
            const Divider(height: 24),
            Text(
              'Facteurs explicables',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const SizedBox(height: 8),
            ...score.factors.map(
              (f) => Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${f.name} (poids ${(f.impact * 100).round()}%)',
                      ),
                    ),
                    SizedBox(
                      width: 100,
                      child: LinearProgressIndicator(value: f.value),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DecisionCard extends StatelessWidget {
  const _DecisionCard({required this.application});

  final LoanApplication application;

  @override
  Widget build(BuildContext context) {
    final approved = application.status == LoanStatus.approved;
    return Card(
      color: approved
          ? Colors.green.withValues(alpha: 0.12)
          : Colors.red.withValues(alpha: 0.12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              approved ? 'Demande approuvée' : 'Demande refusée',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              'Montant demandé: '
              '${formatMoney(application.requestedAmountMinor, application.currency)}',
            ),
            Text(
              'Plafond accordé: '
              '${formatMoney(application.maxLoanMinor, application.currency)}',
            ),
            Text('Durée: ${application.recommendedTermDays} jours'),
          ],
        ),
      ),
    );
  }
}
