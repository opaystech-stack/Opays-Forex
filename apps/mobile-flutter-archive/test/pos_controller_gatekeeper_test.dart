import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/core/sync/sync_queue_repository.dart';
import 'package:opaysbiz/features/pos/application/pos_controller.dart';
import 'package:opaysbiz/features/pos/data/catalog_source.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';
import 'package:opaysbiz/features/pos/data/synchronizer.dart';

/// Synchroniseur factice : succès (en ligne).
class _OkSynchronizer implements Synchronizer {
  @override
  Future<bool> flush(List<SyncChange> pending) async => true;
}

/// Synchroniseur factice : hors-ligne (les modifications restent en file).
class _OfflineSynchronizer implements Synchronizer {
  @override
  Future<bool> flush(List<SyncChange> pending) async => false;
}

/// Vérifie que la validation manuelle de la Caisse passe par le **Gatekeeper**
/// (`SalesRepository.commitConfirmedSale`, `SaleType.manual`) et non par une
/// écriture directe en base — cohérence d'architecture avec la vente vocale.
void main() {
  late AppDatabase db;
  late SalesRepository salesRepository;
  late CatalogSource catalogSource;
  late SyncQueueRepository syncQueue;

  const storeId = 'store-1';
  ({String tenantId, String storeId}) attribution() =>
      (tenantId: 'tenant-1', storeId: storeId);

  Future<void> seedProduct(String id, String name, int priceMinor) async {
    await db.into(db.products).insert(
          ProductsCompanion.insert(
            id: id,
            sku: 'SKU-$id',
            name: name,
            sellingPriceMinor: priceMinor,
            storeId: const Value(storeId),
            updatedAt: DateTime.now().toUtc(),
          ),
        );
  }

  PosController build(Synchronizer sync) => PosController(
        salesRepository: salesRepository,
        catalogSource: catalogSource,
        syncQueue: syncQueue,
        synchronizer: sync,
        attribution: attribution,
      );

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    salesRepository = SalesRepository(db, LocalWrite(db));
    catalogSource = DriftCatalogSource(db);
    syncQueue = SyncQueueRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  test('valider la vente persiste une Vente MANUAL via le Gatekeeper', () async {
    await seedProduct('p1', 'Tissu wax', 2500);
    final controller = build(_OkSynchronizer());
    await controller.load();

    controller
      ..addToCart('p1')
      ..addToCart('p1');
    await controller.recordSaleOffline();
    final sales = await db.select(db.sales).get();
    expect(sales, hasLength(1));
    expect(sales.single.saleType, 'MANUAL');
    expect(sales.single.totalMinor, 5000);
    expect(controller.state.lastSaleTotalMinor, 5000);
    // 1 vente + 1 mouvement = 2 entrées File_Sync.
    expect(controller.state.pendingCount, 2);
  });

  test('synchronisation en ligne purge la File_Sync', () async {
    await seedProduct('p1', 'Tissu wax', 2500);
    final controller = build(_OkSynchronizer());
    await controller.load();
    controller.addToCart('p1');
    await controller.recordSaleOffline();
    expect(controller.state.pendingCount, 2);

    await controller.synchronize();
    expect(controller.state.pendingCount, 0);
    expect(controller.state.syncMessage, 'Synchronise');
    expect(await db.select(db.pendingSync).get(), isEmpty);
  });

  test('hors-ligne : la vente reste en File_Sync, message non bloquant',
      () async {
    await seedProduct('p1', 'Tissu wax', 2500);
    final controller = build(_OfflineSynchronizer());
    await controller.load();
    controller.addToCart('p1');
    await controller.recordSaleOffline();

    await controller.synchronize();
    expect(controller.state.pendingCount, 2);
    expect(controller.state.syncMessage, contains('Hors ligne'));
    expect(await db.select(db.pendingSync).get(), hasLength(2));
  });
}
