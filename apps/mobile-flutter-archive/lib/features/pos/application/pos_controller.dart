import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/sync/sync_client.dart';
import '../../../core/sync/sync_models.dart';
import '../../../core/sync/sync_queue_repository.dart';
import '../../../domain/entities/cart_line.dart';
import '../../../domain/entities/sale_draft.dart';
import '../../../domain/money.dart';
import '../../../domain/sale_calculator.dart';
import '../data/catalog_source.dart';
import '../data/sales_repository.dart';
import '../data/synchronizer.dart';
import '../domain/pos_models.dart';

/// Repository de File_Sync, construit sur le Stockage_Local Drift.
final syncQueueRepositoryProvider = Provider<SyncQueueRepository>(
  (ref) => SyncQueueRepository(ref.watch(appDatabaseProvider)),
);

/// Fournit l'implémentation de synchronisation (surchargée par un faux en test).
final synchronizerProvider = Provider<Synchronizer>(
  (ref) => NetworkSynchronizer(SyncClient(ref.watch(apiClientProvider))),
);

/// Contrôleur de la caisse (POS) — logique offline-first **sous Gatekeeper**.
///
/// La validation manuelle d'une vente suit exactement la même chaîne que la
/// vente vocale : un [SaleDraft] (`SaleType.manual`) est construit en mémoire à
/// partir du panier, puis persisté **uniquement** via
/// [SalesRepository.commitConfirmedSale] (écriture locale + File_Sync atomique).
/// Aucune écriture directe en base depuis l'UI : cohérence d'architecture.
final posControllerProvider =
    StateNotifierProvider.autoDispose<PosController, PosState>((ref) {
  return PosController(
    salesRepository: ref.watch(salesRepositoryProvider),
    catalogSource: ref.watch(catalogSourceProvider),
    syncQueue: ref.watch(syncQueueRepositoryProvider),
    synchronizer: ref.watch(synchronizerProvider),
    attribution: () => ref.read(saleAttributionProvider),
  )..load();
});

/// Gère le panier, l'enregistrement local des ventes (Gatekeeper) et la
/// File_Sync.
class PosController extends StateNotifier<PosState> {
  PosController({
    required SalesRepository salesRepository,
    required CatalogSource catalogSource,
    required SyncQueueRepository syncQueue,
    required Synchronizer synchronizer,
    required ({String tenantId, String storeId}) Function() attribution,
  })  : _salesRepository = salesRepository,
        _catalogSource = catalogSource,
        _syncQueue = syncQueue,
        _synchronizer = synchronizer,
        _attribution = attribution,
        super(const PosState(catalog: [], cart: {}, pendingCount: 0));

  final SalesRepository _salesRepository;
  final CatalogSource _catalogSource;
  final SyncQueueRepository _syncQueue;
  final Synchronizer _synchronizer;
  final ({String tenantId, String storeId}) Function() _attribution;

  Currency get _currency =>
      state.catalog.isEmpty ? Currency.usd : state.catalog.first.currency;

  /// Charge le Catalogue de la Boutique_Active depuis le Stockage_Local et
  /// rafraîchit le compteur de File_Sync — sans aucun appel réseau (R10.4).
  Future<void> load() async {
    final catalog =
        await _catalogSource.productsForStore(_attribution().storeId);
    final pending = await _syncQueue.count();
    if (!mounted) return;
    state = state.copyWith(catalog: catalog, pendingCount: pending);
  }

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

  List<CartLine> _cartLines() {
    return state.cart.entries.map((entry) {
      final product = state.catalog.firstWhere((p) => p.id == entry.key);
      return CartLine(
        productId: product.id,
        name: product.name,
        unitPriceMinor: product.unitPriceMinor,
        quantity: entry.value,
      );
    }).toList(growable: false);
  }

  /// Total courant du panier (unités mineures) ; 0 si le panier est vide.
  int get cartTotalMinor {
    if (state.cartIsEmpty) return 0;
    return computeSale(
      currency: _currency,
      lines: _cartLines()
          .map(
            (l) => SaleLineInput(
              productId: l.productId,
              quantity: l.quantity,
              unitPriceMinor: l.unitPriceMinor,
            ),
          )
          .toList(growable: false),
    ).totalMinor;
  }

  /// Enregistre la vente manuelle via le **Gatekeeper** (offline-first).
  ///
  /// Construit un [SaleDraft] (`SaleType.manual`) à partir du panier puis le
  /// confirme via [SalesRepository.commitConfirmedSale] : écriture locale
  /// d'abord, décrément immédiat du stock et mise en File_Sync, le tout sans
  /// réseau (R10.1, R10.2, R10.3). L'attribution (Tenant + Boutique_Active) est
  /// résolue au moment de la validation (R10.6).
  Future<void> recordSaleOffline() async {
    if (state.cartIsEmpty) return;
    final draft = SaleDraft(
      lines: _cartLines(),
      currency: _currency,
      saleType: SaleType.manual,
    );
    final attribution = _attribution();
    final result = await _salesRepository.commitConfirmedSale(
      draft,
      tenantId: attribution.tenantId,
      storeId: attribution.storeId,
    );
    final pending = await _syncQueue.count();
    if (!mounted) return;
    state = state.copyWith(
      cart: const {},
      pendingCount: pending,
      lastSaleTotalMinor: result.totalMinor,
      clearSyncMessage: true,
    );
  }

  /// Déclenche la synchronisation : push des modifications en attente (ordre
  /// FIFO) via le [Synchronizer], purge des entrées confirmées, puis rafraîchit
  /// le compteur.
  ///
  /// En cas d'échec (hors ligne), les modifications restent en File_Sync et un
  /// message non bloquant est affiché (R17.4, R17.5).
  Future<void> synchronize() async {
    final pushed = await _syncQueue.pending();
    if (pushed.isEmpty) {
      state = state.copyWith(pendingCount: 0, syncMessage: 'Synchronise');
      return;
    }
    final ok = await _synchronizer.flush(
      pushed.map((e) => e.change).toList(growable: false),
    );
    if (!ok) {
      // Offline-first : aucun message « connexion requise » ; on conserve la
      // file pour retry (R17.4, R17.5).
      if (!mounted) return;
      state = state.copyWith(
        syncMessage: 'Hors ligne — en attente de synchronisation',
      );
      return;
    }
    // Push abouti : purge des entrées effectivement poussées (traitées comme
    // confirmées par le Synchronizer).
    final results = pushed
        .map(
          (e) => SyncChangeResult(
            id: e.change.id,
            entity: syncEntityWire(e.change.entity),
            status: 'applied',
          ),
        )
        .toList(growable: false);
    await _syncQueue.purgeConfirmed(pushed: pushed, results: results);
    final pending = await _syncQueue.count();
    if (!mounted) return;
    state = state.copyWith(pendingCount: pending, syncMessage: 'Synchronise');
  }
}
