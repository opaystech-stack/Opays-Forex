import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../domain/money.dart';

/// Données minimales d'un brouillon de vente présentées à la confirmation.
class SaleDraftPreview {
  const SaleDraftPreview({
    required this.productName,
    required this.quantity,
    required this.unitPriceMinor,
    required this.currency,
  });

  final String productName;
  final int quantity;
  final int unitPriceMinor;
  final Currency currency;

  int get totalMinor => quantity * unitPriceMinor;
}

/// Contenu de la pop-up de confirmation : affichage géant et lisible des
/// détails de la commande + boutons de validation rapides.
///
/// Conçu pour être passé à `showAnimatedDialog` (transition zoom + fondu).
class ConfirmationDialogContent extends StatelessWidget {
  const ConfirmationDialogContent({required this.draft, super.key});

  final SaleDraftPreview draft;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.all(AppSpacing.sm),
              decoration: BoxDecoration(
                color: AppColors.surfaceMuted,
                borderRadius: BorderRadius.circular(AppRadii.sm),
              ),
              child: const Icon(Icons.shopping_bag_outlined,
                  color: AppColors.accent),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text('Confirmer la vente', style: text.titleLarge),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.lg),
        _DetailRow(label: 'Produit', value: draft.productName),
        _DetailRow(label: 'Quantité', value: '${draft.quantity}'),
        _DetailRow(
          label: 'Prix unitaire',
          value: formatMoney(draft.unitPriceMinor, draft.currency),
        ),
        const SizedBox(height: AppSpacing.md),
        Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.md,
          ),
          decoration: BoxDecoration(
            color: AppColors.surfaceMuted,
            borderRadius: BorderRadius.circular(AppRadii.sm),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Total', style: text.titleMedium),
              Text(
                formatMoney(draft.totalMinor, draft.currency),
                // Total affiché en grand, conformément à la charte.
                style: text.headlineMedium?.copyWith(
                  color: AppColors.accent,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => Navigator.of(context).pop(false),
                child: const Padding(
                  padding: EdgeInsets.symmetric(vertical: 4),
                  child: Text('Annuler'),
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: FilledButton(
                onPressed: () => Navigator.of(context).pop(true),
                child: const Padding(
                  padding: EdgeInsets.symmetric(vertical: 4),
                  child: Text('Confirmer'),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _DetailRow extends StatelessWidget {
  const _DetailRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: text.bodyMedium),
          Text(
            value,
            style: text.titleMedium?.copyWith(color: AppColors.textPrimary),
          ),
        ],
      ),
    );
  }
}
