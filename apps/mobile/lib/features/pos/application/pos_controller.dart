import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/providers.dart';
import '../../../core/sync/sync_client.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/money.dart';
import '../../../domain/sale_calculator.dart';
import '../data/synchronizer.dart';
import '../domain/pos_models.dart';

/// Fournit l'implémentation de synchronisation (surchargée par un faux en test).
final synchronizerProvider = Provider<Synchronizer>(
  (ref) => NetworkSynchronizer(SyncClient(ref.watch(apiClientProvider))),
);

/// Contrôleur de la caisse (POS) — logique offline-first.
final posControllerProvider =
    StateNotifierProvider<PosController, PosState>((ref) {
  return PosController(ref.watch(synchronizerProvider));
});

/// Catalogue de démonstration chargé localement (aucune dépendance réseau).
const List<PosProduct> _demoCatalog = [
  PosProduct(
    id: 'demo-1',
    name: 'Tissu wax (6 yards)',
    unitPriceMinor: 2500,
    currency: Currency.usd,
  ),
  PosProduct(
    id: 'demo-2',
    name: 'Collier en perles',
    unitPriceMinor: 4500,
    currency: Currency.usd,
  ),
  PosProduct(
    id: 'demo-3',
    name: 'Sac brodé',
    unitPriceMinor: 8000,
    currency: Currency.usd,
  ),
];

/// Gère le panier, l'enregistrement local des ventes et la file de synchronisation.
class PosController extends StateNotifier<PosState> {
  PosController(this._synchronizer)
      : super(
          const PosState(catalog: _demoCatalog, cart: {}, pendingCount: 0),
        );

  final Synchronizer _synchronizer;
  final Uuid _uuid = const Uuid();

  /// Modifications locales en attente d'envoi au serveur.
  final List<SyncChange> _pending = [];

  Currency get _currency =>
      state.catalog.isEmpty ? Currency.usd : state.catalog.first.currency;

  void addToCart(String productId) {
    final cart = Map<String, int>.from(state.cart);
    cart[productId] = (cart[productId] ?? 0) + 1;
    state = state.copyWith(cart: cart, clearSyncMessage: true);
  }

  void removeFromCart(String productId) {
    final cart = Map<String, int>.from(state.cart);
    final current = cart[productId] ?? 0;
    if (current <= 1) {
      cart.remove(productId);
    } else {
      cart[productId] = current - 1;
    }
    state = state.copyWith(cart: cart);
  }

  List<SaleLineInput> _cartLines() {
    return state.cart.entries.map((entry) {
      final product = state.catalog.firstWhere((p) => p.id == entry.key);
      return SaleLineInput(
        productId: product.id,
        quantity: entry.value,
        unitPriceMinor: product.unitPriceMinor,
      );
    }).toList();
  }

  /// Total courant du panier (unités mineures) ; 0 si le panier est vide.
  int get cartTotalMinor {
    if (state.cartIsEmpty) return 0;
    return computeSale(currency: _currency, lines: _cartLines()).totalMinor;
  }

  /// Enregistre la vente EN LOCAL d'abord (offline-first) et la met en file de sync.
  void recordSaleOffline() {
    if (state.cartIsEmpty) return;
    final sale = computeSale(currency: _currency, lines: _cartLines());
    final saleId = _uuid.v4();
    _pending.add(
      SyncChange(
        entity: SyncEntity.sale,
        id: saleId,
        updatedAt: DateTime.now().toUtc(),
        data: {
          'id': saleId,
          'currency': currencyCode(sale.currency),
          'subtotalMinor': sale.subtotalMinor,
          'discountMinor': sale.discountMinor,
          'totalMinor': sale.totalMinor,
          'lines': sale.lines
              .map(
                (l) => {
                  'productId': l.productId,
                  'quantity': l.quantity,
                  'unitPriceMinor': l.unitPriceMinor,
                  'lineDiscountMinor': l.lineDiscountMinor,
                },
              )
              .toList(),
        },
      ),
    );
    state = state.copyWith(
      cart: const {},
      pendingCount: _pending.length,
      lastSaleTotalMinor: sale.totalMinor,
      clearSyncMessage: true,
    );
  }

  /// Déclenche la synchronisation des modifications en attente.
  Future<void> synchronize() async {
    final ok = await _synchronizer.flush(List.unmodifiable(_pending));
    if (ok) {
      _pending.clear();
      state = state.copyWith(pendingCount: 0, syncMessage: 'Synchronise');
    } else {
      state = state.copyWith(
        syncMessage: 'Hors ligne — en attente de synchronisation',
      );
    }
  }
}
