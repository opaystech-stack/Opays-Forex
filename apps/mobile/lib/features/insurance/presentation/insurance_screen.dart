import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../domain/money.dart';
import '../data/insurance_repository.dart';
import '../domain/insurance.dart';

final insuranceRepositoryProvider = Provider<InsuranceRepository>(
  (ref) => InsuranceRepository(ref.watch(apiClientProvider)),
);

final insuranceProductsProvider =
    FutureProvider<List<InsuranceProduct>>(
  (ref) => ref.watch(insuranceRepositoryProvider).fetchProducts(),
);

/// Écran « Assurance » : catalogue de couvertures + souscription.
class InsuranceScreen extends ConsumerWidget {
  const InsuranceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final productsAsync = ref.watch(insuranceProductsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Assurance')),
      body: productsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Erreur de chargement: $e')),
        data: (products) => ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: products.length,
          separatorBuilder: (_, __) => const SizedBox(height: 12),
          itemBuilder: (context, i) => _ProductCard(product: products[i]),
        ),
      ),
    );
  }
}

class _ProductCard extends ConsumerWidget {
  const _ProductCard({required this.product});

  final InsuranceProduct product;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              product.name,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 4),
            Text(coverageTypeLabel(product.coverageType)),
            Text('Taux de base: ${product.baseRateMicro / 10000}%'),
            Text(
              'Prime minimale: '
              '${formatMoney(product.minPremiumMinor, product.currency)}',
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.tonal(
                onPressed: () => _openSubscribeSheet(context, ref),
                child: const Text('Souscrire'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openSubscribeSheet(BuildContext context, WidgetRef ref) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _SubscribeSheet(product: product),
    );
  }
}

class _SubscribeSheet extends ConsumerStatefulWidget {
  const _SubscribeSheet({required this.product});

  final InsuranceProduct product;

  @override
  ConsumerState<_SubscribeSheet> createState() => _SubscribeSheetState();
}

class _SubscribeSheetState extends ConsumerState<_SubscribeSheet> {
  final _formKey = GlobalKey<FormState>();
  final _amountController = TextEditingController();
  int _termDays = 90;
  bool _submitting = false;

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _submitting = true);
    final major = double.parse(_amountController.text.replaceAll(',', '.'));
    final factor = minorUnitDigits(widget.product.currency) == 0 ? 1 : 100;
    final insuredAmountMinor = (major * factor).round();
    try {
      final policy = await ref.read(insuranceRepositoryProvider).subscribe(
            product: widget.product,
            insuredAmountMinor: insuredAmountMinor,
            termDays: _termDays,
          );
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Police ${policy.status.name} — prime '
            '${formatMoney(policy.premiumMinor, policy.currency)}',
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Souscrire — ${widget.product.name}',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _amountController,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(
                labelText: 'Montant assuré '
                    '(${currencyCode(widget.product.currency)})',
                border: const OutlineInputBorder(),
              ),
              validator: (v) {
                final value =
                    double.tryParse((v ?? '').replaceAll(',', '.'));
                if (value == null || value <= 0) {
                  return 'Saisissez un montant valide';
                }
                return null;
              },
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<int>(
              initialValue: _termDays,
              decoration: const InputDecoration(
                labelText: 'Durée',
                border: OutlineInputBorder(),
              ),
              items: const [
                DropdownMenuItem(value: 30, child: Text('30 jours')),
                DropdownMenuItem(value: 90, child: Text('90 jours')),
                DropdownMenuItem(value: 180, child: Text('180 jours')),
                DropdownMenuItem(value: 365, child: Text('365 jours')),
              ],
              onChanged: (v) => setState(() => _termDays = v ?? 90),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _submitting ? null : _submit,
              child: _submitting
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Confirmer la souscription'),
            ),
          ],
        ),
      ),
    );
  }
}
