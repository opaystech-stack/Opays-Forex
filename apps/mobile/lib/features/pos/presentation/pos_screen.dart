import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../application/pos_controller.dart';

/// Écran de caisse (POS) — vente offline-first.
///
/// Le commerçant ajoute des produits au panier (cartes produits blanches et
/// épurées, grands prix), enregistre la vente (d'abord persistée localement),
/// puis déclenche la synchronisation.
class PosScreen extends ConsumerWidget {
  const PosScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(posControllerProvider);
    final controller = ref.read(posControllerProvider.notifier);
    final text = Theme.of(context).textTheme;
    final currency =
        state.catalog.isEmpty ? Currency.usd : state.catalog.first.currency;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Caisse'),
        actions: [
          IconButton(
            key: const Key('open_menu'),
            icon: const Icon(Icons.apps_rounded),
            tooltip: 'Autres fonctionnalités',
            onPressed: () => Navigator.of(context).pushNamed('/home'),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: Center(
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppRadii.pill),
                ),
                child: Text(
                  'En attente: ${state.pendingCount}',
                  key: const Key('pending_count'),
                  style: text.bodySmall?.copyWith(
                    color: AppColors.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                Text('Catalogue', style: text.titleMedium),
                const SizedBox(height: AppSpacing.md),
                ...state.catalog.map(
                  (product) => Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.md),
                    child: AppCard(
                      key: Key('product_${product.id}'),
                      child: Row(
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius:
                                  BorderRadius.circular(AppRadii.sm),
                            ),
                            child: const Icon(
                              Icons.inventory_2_rounded,
                              color: AppColors.accent,
                              size: 22,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  product.name,
                                  style: text.titleMedium,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  formatMoney(
                                    product.unitPriceMinor,
                                    product.currency,
                                  ),
                                  // Grand prix lisible, accent de la charte.
                                  style: text.titleLarge?.copyWith(
                                    color: AppColors.accent,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm,
                              vertical: AppSpacing.xs,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius:
                                  BorderRadius.circular(AppRadii.pill),
                            ),
                            child: Text(
                              'x${state.cart[product.id] ?? 0}',
                              style: text.titleMedium,
                            ),
                          ),
                          IconButton(
                            key: Key('add_${product.id}'),
                            icon: const Icon(Icons.add_circle_rounded),
                            color: AppColors.accent,
                            iconSize: 32,
                            onPressed: () => controller.addToCart(product.id),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (state.lastSaleTotalMinor != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: AppCard(
                key: const Key('sale_confirmation'),
                color: AppColors.success.withValues(alpha: 0.10),
                child: Row(
                  children: [
                    const Icon(Icons.check_circle_rounded,
                        color: AppColors.success),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Text(
                        'Vente enregistree (hors ligne) : '
                        '${formatMoney(state.lastSaleTotalMinor!, currency)}',
                        style: text.bodyMedium?.copyWith(
                          color: AppColors.textPrimary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          if (state.syncMessage != null)
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.lg,
                vertical: AppSpacing.xs,
              ),
              child: Text(
                state.syncMessage!,
                key: const Key('sync_status'),
                style: text.bodySmall,
              ),
            ),
          SafeArea(
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: const BoxDecoration(
                color: AppColors.surface,
                boxShadow: AppShadows.soft,
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Total: ${formatMoney(controller.cartTotalMinor, currency)}',
                      key: const Key('cart_total'),
                      style: text.titleLarge,
                    ),
                  ),
                  OutlinedButton(
                    key: const Key('sync_button'),
                    onPressed: controller.synchronize,
                    child: const Text('Synchroniser'),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  FilledButton(
                    key: const Key('validate_sale'),
                    onPressed:
                        state.cartIsEmpty ? null : controller.recordSaleOffline,
                    child: const Text('Valider la vente'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
