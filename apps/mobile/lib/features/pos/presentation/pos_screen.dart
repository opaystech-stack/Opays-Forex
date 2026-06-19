import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../domain/money.dart';
import '../application/pos_controller.dart';

/// Écran de caisse (POS) — vente offline-first.
///
/// Le commerçant ajoute des produits au panier, enregistre la vente (qui est
/// d'abord persistée localement), puis déclenche la synchronisation.
class PosScreen extends ConsumerWidget {
  const PosScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(posControllerProvider);
    final controller = ref.read(posControllerProvider.notifier);
    final currency =
        state.catalog.isEmpty ? Currency.usd : state.catalog.first.currency;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Caisse'),
        actions: [
          IconButton(
            key: const Key('open_menu'),
            icon: const Icon(Icons.apps),
            tooltip: 'Autres fonctionnalités',
            onPressed: () => Navigator.of(context).pushNamed('/home'),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Center(
              child: Text(
                'En attente: ${state.pendingCount}',
                key: const Key('pending_count'),
              ),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text('Catalogue', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                ...state.catalog.map(
                  (product) => Card(
                    key: Key('product_${product.id}'),
                    child: ListTile(
                      title: Text(product.name),
                      subtitle:
                          Text(formatMoney(product.unitPriceMinor, product.currency)),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text('x${state.cart[product.id] ?? 0}'),
                          const SizedBox(width: 8),
                          IconButton(
                            key: Key('add_${product.id}'),
                            icon: const Icon(Icons.add_circle_outline),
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
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Card(
                key: const Key('sale_confirmation'),
                color: Colors.green.withValues(alpha: 0.12),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    'Vente enregistree (hors ligne) : '
                    '${formatMoney(state.lastSaleTotalMinor!, currency)}',
                  ),
                ),
              ),
            ),
          if (state.syncMessage != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Text(
                state.syncMessage!,
                key: const Key('sync_status'),
              ),
            ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Total: ${formatMoney(controller.cartTotalMinor, currency)}',
                      key: const Key('cart_total'),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  OutlinedButton(
                    key: const Key('sync_button'),
                    onPressed: controller.synchronize,
                    child: const Text('Synchroniser'),
                  ),
                  const SizedBox(width: 8),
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
