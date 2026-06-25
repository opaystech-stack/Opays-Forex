import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../../pos/data/catalog_source.dart';
import '../../pos/domain/pos_models.dart';
import '../application/order_link_share_controller.dart';
import '../application/order_link_share_state.dart';
import '../data/order_link_repository.dart';
import '../domain/order_link.dart';

/// Produits de la Boutique_Active disponibles pour générer un Lien_Commande,
/// lus **exclusivement en local** (offline-first, aucun chargement bloquant).
final orderLinkCatalogProvider = FutureProvider<List<PosProduct>>((ref) {
  final storeId = ref.watch(activeStoreIdProvider);
  return ref.watch(catalogSourceProvider).productsForStore(storeId);
});

/// Message d'invitation **français** par défaut accompagnant le Lien_Commande
/// partagé sur WhatsApp.
String _defaultShareMessage(PosProduct product) =>
    'Commandez « ${product.name} » directement sur WhatsApp :';

/// Écran « Liens de commande » — génération + Partage_WhatsApp en une action
/// (R12.2), gestion d'échec avec nouvelle tentative (R12.4) et liste des liens
/// existants de la Boutique_Active (R12.3).
///
/// Aligné sur la charte OpaysBiz (cartes blanches arrondies, ombres douces,
/// accents turquoise) et les règles d'accessibilité (cibles tactiles ≥ 48 dp,
/// libellés en français).
class OrderLinksScreen extends ConsumerWidget {
  const OrderLinksScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Réagit aux transitions du partage : succès → rafraîchit la liste +
    // confirmation ; échec → message français + action « Réessayer » (R12.4).
    ref.listen<OrderLinkShareState>(orderLinkShareControllerProvider,
        (previous, next) {
      if (previous?.phase == next.phase) return;
      switch (next.phase) {
        case OrderLinkSharePhase.shared:
          ref.invalidate(orderLinksListProvider);
          _showSnack(context, 'Lien de commande partagé sur WhatsApp.');
          ref.read(orderLinkShareControllerProvider.notifier).acknowledge();
        case OrderLinkSharePhase.createFailed:
        case OrderLinkSharePhase.shareFailed:
          _showRetrySnack(
            context,
            next.message ?? 'La génération du lien a échoué. Réessayez.',
            () => ref.read(orderLinkShareControllerProvider.notifier).retry(),
          );
        case OrderLinkSharePhase.idle:
        case OrderLinkSharePhase.creating:
        case OrderLinkSharePhase.sharing:
          break;
      }
    });

    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Liens de commande')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Text('Générer un lien produit', style: text.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          const _GenerateSection(),
          const SizedBox(height: AppSpacing.lg),
          Text('Liens existants', style: text.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          const _ExistingLinksSection(),
        ],
      ),
    );
  }

  static void _showSnack(BuildContext context, String message) {
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  static void _showRetrySnack(
    BuildContext context,
    String message,
    VoidCallback onRetry,
  ) {
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          duration: const Duration(seconds: 6),
          action: SnackBarAction(label: 'Réessayer', onPressed: onRetry),
        ),
      );
  }
}

/// Section de génération : choix d'un produit de la Boutique_Active puis
/// génération + partage en une seule action (R12.2).
class _GenerateSection extends ConsumerWidget {
  const _GenerateSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final catalogAsync = ref.watch(orderLinkCatalogProvider);
    final shareState = ref.watch(orderLinkShareControllerProvider);

    return catalogAsync.when(
      loading: () => const AppCard(
        child: Center(
          child: Padding(
            padding: EdgeInsets.all(AppSpacing.md),
            child: CircularProgressIndicator(),
          ),
        ),
      ),
      error: (e, _) => AppCard(
        child: Text('Erreur de chargement du catalogue : $e'),
      ),
      data: (products) {
        if (products.isEmpty) {
          return const _EmptyHint(
            icon: Icons.inventory_2_outlined,
            message: 'Aucun produit dans la boutique active. Ajoutez un '
                'produit pour générer un lien de commande.',
          );
        }
        return AppCard(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
          child: Column(
            children: [
              for (final product in products)
                _ProductRow(
                  product: product,
                  // Une seule action génère le lien et ouvre WhatsApp (R12.2).
                  // Désactivée pendant un partage en cours pour éviter les
                  // déclenchements concurrents.
                  busy: shareState.isBusy &&
                      shareState.productId == product.id,
                  enabled: !shareState.isBusy,
                  onShare: () => ref
                      .read(orderLinkShareControllerProvider.notifier)
                      .generateAndShare(
                        product.id,
                        message: _defaultShareMessage(product),
                      ),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _ProductRow extends StatelessWidget {
  const _ProductRow({
    required this.product,
    required this.busy,
    required this.enabled,
    required this.onShare,
  });

  final PosProduct product;
  final bool busy;
  final bool enabled;
  final VoidCallback onShare;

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
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  product.name,
                  style: text.bodyMedium?.copyWith(
                    color: DesignTokens.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  formatMoney(product.unitPriceMinor, product.currency),
                  style: text.bodySmall,
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          FilledButton.icon(
            onPressed: enabled ? onShare : null,
            icon: busy
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: DesignTokens.textPrimary,
                    ),
                  )
                : const Icon(Icons.share_rounded, size: 18),
            label: const Text('Partager'),
          ),
        ],
      ),
    );
  }
}

/// Section listant les Liens_Commande existants de la Boutique_Active (R12.3).
class _ExistingLinksSection extends ConsumerWidget {
  const _ExistingLinksSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final linksAsync = ref.watch(orderLinksListProvider);
    return linksAsync.when(
      loading: () => const AppCard(
        child: Center(
          child: Padding(
            padding: EdgeInsets.all(AppSpacing.md),
            child: CircularProgressIndicator(),
          ),
        ),
      ),
      error: (e, _) => AppCard(
        child: Text(
          e is OrderLinkException
              ? e.message
              : 'Erreur de chargement des liens : $e',
        ),
      ),
      data: (links) {
        if (links.isEmpty) {
          return const _EmptyHint(
            icon: Icons.link_off_rounded,
            message: 'Aucun lien de commande pour le moment.',
          );
        }
        return AppCard(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
          child: Column(
            children: [
              for (final link in links) _OrderLinkRow(link: link),
            ],
          ),
        );
      },
    );
  }
}

class _OrderLinkRow extends StatelessWidget {
  const _OrderLinkRow({required this.link});

  final OrderLink link;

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
            link.active ? Icons.link_rounded : Icons.link_off_rounded,
            color: link.active ? DesignTokens.accent : DesignTokens.textSecondary,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  link.productName.isEmpty ? 'Produit' : link.productName,
                  style: text.bodyMedium?.copyWith(
                    color: DesignTokens.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  formatMoney(
                    link.unitPriceMinor,
                    currencyFromCode(link.currency),
                  ),
                  style: text.bodySmall,
                ),
              ],
            ),
          ),
          if (!link.active)
            Text('Inactif', style: text.bodySmall),
        ],
      ),
    );
  }
}

class _EmptyHint extends StatelessWidget {
  const _EmptyHint({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      child: Row(
        children: [
          Icon(icon, color: DesignTokens.textSecondary),
          const SizedBox(width: AppSpacing.md),
          Expanded(child: Text(message, style: text.bodyMedium)),
        ],
      ),
    );
  }
}
