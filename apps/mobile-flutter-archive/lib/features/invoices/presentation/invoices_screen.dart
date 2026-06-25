import 'package:drift/drift.dart' show OrderingMode, OrderingTerm;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import 'invoice_view.dart';

/// Vue allégée d'une Vente locale pour la liste des Factures.
class SaleSummary {
  const SaleSummary({
    required this.id,
    required this.totalMinor,
    required this.currency,
    required this.createdAt,
  });

  /// Identifiant de la Vente (clé pour ouvrir [InvoiceView]).
  final String id;

  /// Total de la Vente en unités mineures.
  final int totalMinor;

  /// Devise de la Vente.
  final Currency currency;

  /// Date de création (locale).
  final DateTime createdAt;
}

/// Ventes récentes de la Boutique_Active, lues **localement** (offline-first).
///
/// Chaque Vente confirmée peut donner lieu à une Facture_PDF partageable
/// (R11.x) ; la facture elle-même est récupérée à la demande via
/// `InvoiceRepository.pdf` (file d'attente offline-first si hors réseau).
final recentSalesProvider = FutureProvider<List<SaleSummary>>((ref) async {
  final storeId = ref.watch(activeStoreIdProvider);
  if (storeId.isEmpty) return const <SaleSummary>[];
  final db = ref.watch(appDatabaseProvider);
  final rows = await (db.select(db.sales)
        ..where((t) => t.storeId.equals(storeId))
        ..orderBy([
          (t) => OrderingTerm(expression: t.createdAt, mode: OrderingMode.desc),
        ])
        ..limit(50))
      .get();
  return rows
      .map(
        (r) => SaleSummary(
          id: r.id,
          totalMinor: r.totalMinor,
          currency: currencyFromCode(r.currency),
          createdAt: r.createdAt,
        ),
      )
      .toList(growable: false);
});

/// Écran Factures — liste des ventes récentes et accès à la Facture_PDF (R11.x).
///
/// Chaque vente confirmée à la Caisse ouvre une [InvoiceView] (affichage PDF +
/// QR + partage WhatsApp). Lecture locale offline-first ; aucun écran
/// « connexion requise ». Libellés français, charte OpaysBiz.
class InvoicesScreen extends ConsumerWidget {
  const InvoicesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final salesAsync = ref.watch(recentSalesProvider);
    final hasActiveStore = ref.watch(activeStoreIdProvider).isNotEmpty;

    return Scaffold(
      appBar: AppBar(title: const Text('Factures')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(recentSalesProvider),
        child: salesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => _Hint(
            icon: Icons.error_outline_rounded,
            message: 'Erreur de chargement : $e',
          ),
          data: (sales) {
            if (!hasActiveStore) {
              return const _Hint(
                icon: Icons.store_mall_directory_outlined,
                message: 'Sélectionnez une boutique active pour voir les '
                    'factures.',
              );
            }
            if (sales.isEmpty) {
              return const _Hint(
                icon: Icons.receipt_long_outlined,
                message: 'Aucune vente enregistrée. Les factures apparaîtront '
                    'ici après une vente.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: sales.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppSpacing.md),
              itemBuilder: (_, index) => _SaleTile(sale: sales[index]),
            );
          },
        ),
      ),
    );
  }
}

class _SaleTile extends StatelessWidget {
  const _SaleTile({required this.sale});

  final SaleSummary sale;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => InvoiceView(saleId: sale.id),
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: DesignTokens.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: const Icon(
              Icons.receipt_long_rounded,
              color: DesignTokens.accent,
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  formatMoney(sale.totalMinor, sale.currency),
                  style: text.titleMedium?.copyWith(
                    color: DesignTokens.textPrimary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  _formatDate(sale.createdAt),
                  style: text.bodySmall,
                ),
              ],
            ),
          ),
          const Icon(
            Icons.chevron_right_rounded,
            color: DesignTokens.textSecondary,
          ),
        ],
      ),
    );
  }

  static String _formatDate(DateTime date) {
    final local = date.toLocal();
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(local.day)}/${two(local.month)}/${local.year} '
        '${two(local.hour)}:${two(local.minute)}';
  }
}

class _Hint extends StatelessWidget {
  const _Hint({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    return ListView(
      children: [
        Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            children: [
              Icon(icon, size: 48, color: DesignTokens.textSecondary),
              const SizedBox(height: AppSpacing.md),
              Text(
                message,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
