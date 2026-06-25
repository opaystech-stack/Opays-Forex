import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../domain/entities/sale_draft.dart';
import '../../../domain/money.dart';
import '../../../domain/sale_calculator.dart';
import '../../pos/domain/stock_service.dart';

/// Contenu de la pop-up de confirmation — le « portail » obligatoire du pattern
/// Gatekeeper : aucune Vente n'est persistée tant que le Commercant n'a pas
/// confirmé ici.
///
/// Affiche, en grand et lisible, chaque ligne du [SaleDraft] dicté (quantité ×
/// produit, prix unitaire) et le total. Si des [shortages] de stock existent, un
/// bandeau d'avertissement **non bloquant** (R10.5) invite à poursuivre ou à
/// annuler — la Vente reste enregistrable malgré un stock insuffisant.
///
/// Conçu pour `showAnimatedDialog` (transition zoom + fondu). `Navigator.pop`
/// renvoie `true` (confirmer / franchir le portail) ou `false` (annuler).
class ConfirmationDialogContent extends StatelessWidget {
  const ConfirmationDialogContent({
    required this.draft,
    this.shortages = const [],
    super.key,
  });

  final SaleDraft draft;
  final List<StockShortage> shortages;

  int get _totalMinor => computeSale(
        currency: draft.currency,
        lines: draft.lines
            .map(
              (l) => SaleLineInput(
                productId: l.productId,
                quantity: l.quantity,
                unitPriceMinor: l.unitPriceMinor,
              ),
            )
            .toList(growable: false),
        discountMinor: draft.discountMinor,
      ).totalMinor;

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
                color: DesignTokens.surfaceMuted,
                borderRadius: BorderRadius.circular(AppRadii.sm),
              ),
              child: const Icon(
                Icons.shopping_bag_outlined,
                color: DesignTokens.accent,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text('Confirmer la vente', style: text.titleLarge),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.lg),
        ...draft.lines.map(
          (line) => Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${line.quantity}× ${line.name}',
                        style: text.titleMedium
                            ?.copyWith(color: DesignTokens.textPrimary),
                      ),
                      Text(
                        '${formatMoney(line.unitPriceMinor, draft.currency)} / unité',
                        style: text.bodySmall,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Text(
                  formatMoney(
                    line.unitPriceMinor * line.quantity,
                    draft.currency,
                  ),
                  style: text.titleMedium
                      ?.copyWith(color: DesignTokens.textPrimary),
                ),
              ],
            ),
          ),
        ),
        if (shortages.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.md),
          _StockWarning(shortages: shortages),
        ],
        const SizedBox(height: AppSpacing.md),
        Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.md,
          ),
          decoration: BoxDecoration(
            color: DesignTokens.surfaceMuted,
            borderRadius: BorderRadius.circular(AppRadii.sm),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Total', style: text.titleMedium),
              Text(
                formatMoney(_totalMinor, draft.currency),
                // Total en grand : marine pour respecter le contraste AA (R19.6).
                style: text.headlineMedium?.copyWith(
                  color: DesignTokens.textPrimary,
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
                key: const Key('cancel_sale'),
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
                key: const Key('confirm_sale'),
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

/// Bandeau d'avertissement de stock insuffisant — informatif et **non
/// bloquant** (R10.5). La Vente reste possible ; seul un rappel visuel est posé.
class _StockWarning extends StatelessWidget {
  const _StockWarning({required this.shortages});

  final List<StockShortage> shortages;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final count = shortages.length;
    final message = count == 1
        ? 'Stock insuffisant pour 1 produit. La vente sera tout de même enregistrée.'
        : 'Stock insuffisant pour $count produits. La vente sera tout de même enregistrée.';
    return Container(
      key: const Key('stock_warning'),
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        // Aplat teinté « danger » (liseré/fond) — le texte reste en marine pour
        // garantir le contraste AA (R19.6).
        color: DesignTokens.danger.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppRadii.sm),
        border: Border.all(color: DesignTokens.danger.withValues(alpha: 0.4)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.warning_amber_rounded,
            color: DesignTokens.danger,
            size: 22,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              message,
              style: text.bodyMedium?.copyWith(color: DesignTokens.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}
