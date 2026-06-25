import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/animated_dialog.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../data/insurance_repository.dart';
import '../domain/insurance.dart';

final insuranceRepositoryProvider = Provider<InsuranceRepository>(
  (ref) => InsuranceRepository(ref.watch(apiClientProvider)),
);

final insuranceProductsProvider = FutureProvider<List<InsuranceProduct>>(
  (ref) => ref.watch(insuranceRepositoryProvider).fetchProducts(),
);

/// Écran « Assurance » : catalogue de couvertures + souscription.
///
/// Cartes blanches arrondies, ombres douces et accents de la charte
/// « ultra-propre, moderne et aérée ».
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
          padding: const EdgeInsets.all(AppSpacing.lg),
          itemCount: products.length,
          separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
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
    final text = Theme.of(context).textTheme;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: DesignTokens.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppRadii.sm),
                ),
                child: const Icon(
                  Icons.shield_rounded,
                  color: DesignTokens.accent,
                  size: 22,
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(product.name, style: text.titleMedium),
                    const SizedBox(height: 2),
                    Text(
                      coverageTypeLabel(product.coverageType),
                      style: text.bodyMedium,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _MetaRow(
            icon: Icons.percent_rounded,
            label: 'Taux de base',
            value: '${product.baseRateMicro / 10000}%',
          ),
          _MetaRow(
            icon: Icons.shield_moon_rounded,
            label: 'Prime minimale',
            value: formatMoney(product.minPremiumMinor, product.currency),
          ),
          const SizedBox(height: AppSpacing.md),
          Align(
            alignment: Alignment.centerRight,
            child: FilledButton(
              onPressed: () => _openSubscribeDialog(context, ref),
              child: const Text('Souscrire'),
            ),
          ),
        ],
      ),
    );
  }

  void _openSubscribeDialog(BuildContext context, WidgetRef ref) {
    showAnimatedDialog<void>(
      context: context,
      builder: (_) => _SubscribeForm(product: product),
    );
  }
}

class _MetaRow extends StatelessWidget {
  const _MetaRow({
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
          Icon(icon, size: 18, color: DesignTokens.textSecondary),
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

/// Formulaire de souscription présenté dans la pop-up animée (zoom + fondu).
class _SubscribeForm extends ConsumerStatefulWidget {
  const _SubscribeForm({required this.product});

  final InsuranceProduct product;

  @override
  ConsumerState<_SubscribeForm> createState() => _SubscribeFormState();
}

class _SubscribeFormState extends ConsumerState<_SubscribeForm> {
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
    final text = Theme.of(context).textTheme;
    return Form(
      key: _formKey,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(AppSpacing.sm),
                decoration: BoxDecoration(
                  color: DesignTokens.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppRadii.sm),
                ),
                child: const Icon(Icons.shield_rounded,
                    color: DesignTokens.accent),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Text(widget.product.name, style: text.titleLarge),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          TextFormField(
            controller: _amountController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: 'Montant assuré '
                  '(${currencyCode(widget.product.currency)})',
              prefixIcon: const Icon(Icons.payments_rounded),
            ),
            validator: (v) {
              final value = double.tryParse((v ?? '').replaceAll(',', '.'));
              if (value == null || value <= 0) {
                return 'Saisissez un montant valide';
              }
              return null;
            },
          ),
          const SizedBox(height: AppSpacing.md),
          DropdownButtonFormField<int>(
            initialValue: _termDays,
            decoration: const InputDecoration(
              labelText: 'Durée',
              prefixIcon: Icon(Icons.event_rounded),
            ),
            items: const [
              DropdownMenuItem(value: 30, child: Text('30 jours')),
              DropdownMenuItem(value: 90, child: Text('90 jours')),
              DropdownMenuItem(value: 180, child: Text('180 jours')),
              DropdownMenuItem(value: 365, child: Text('365 jours')),
            ],
            onChanged: (v) => setState(() => _termDays = v ?? 90),
          ),
          const SizedBox(height: AppSpacing.lg),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed:
                      _submitting ? null : () => Navigator.of(context).pop(),
                  child: const Padding(
                    padding: EdgeInsets.symmetric(vertical: 4),
                    child: Text('Annuler'),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: FilledButton(
                  onPressed: _submitting ? null : _submit,
                  child: _submitting
                      ? const SizedBox(
                          height: 18,
                          width: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Padding(
                          padding: EdgeInsets.symmetric(vertical: 4),
                          child: Text('Confirmer'),
                        ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
