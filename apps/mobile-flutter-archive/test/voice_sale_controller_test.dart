import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/features/pos/data/catalog_source.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_sale_controller.dart';
import 'package:opaysbiz/features/voice_sale/domain/stt_service.dart';

/// Faux moteur STT : restitue un transcript prédéfini à l'écoute, sans aucun
/// matériel ni réseau (privacy-by-design, testable).
class FakeStt implements SttService {
  FakeStt({this.available = true, this.transcript = ''});

  bool available;
  String transcript;
  bool initialized = false;
  bool stopped = false;
  bool canceled = false;

  @override
  bool get isAvailable => initialized && available;

  @override
  Future<bool> initialize() async {
    initialized = true;
    return available;
  }

  @override
  Future<void> startListening({
    required void Function(SttResult result) onResult,
    String localeId = 'fr_FR',
  }) async {
    if (!available) return;
    onResult(SttResult(transcript: transcript, isFinal: true));
  }

  @override
  Future<void> stopListening() async => stopped = true;

  @override
  Future<void> cancel() async => canceled = true;
}

void main() {
  late AppDatabase db;
  late SalesRepository salesRepository;
  late CatalogSource catalogSource;

  const tenantId = 'tenant-1';
  const storeId = 'store-1';

  ({String tenantId, String storeId}) attribution() =>
      (tenantId: tenantId, storeId: storeId);

  Future<void> seedProduct({
    required String id,
    required String name,
    required int priceMinor,
    int stockIn = 0,
  }) async {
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
    if (stockIn > 0) {
      await db.into(db.stockMovements).insert(
            StockMovementsCompanion.insert(
              id: 'mv-in-$id',
              productId: id,
              type: 'IN',
              quantity: stockIn,
              createdAt: DateTime.now().toUtc(),
            ),
          );
    }
  }

  VoiceSaleController buildController(FakeStt stt) => VoiceSaleController(
        stt: stt,
        salesRepository: salesRepository,
        catalogSource: catalogSource,
        attribution: attribution,
      );

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    salesRepository = SalesRepository(db, LocalWrite(db));
    catalogSource = DriftCatalogSource(db);
  });

  tearDown(() async {
    await db.close();
  });

  group('Gatekeeper — la voix ne persiste JAMAIS avant confirmation', () {
    test('un brouillon construit ne touche ni Ventes, ni Stock, ni File_Sync',
        () async {
      await seedProduct(
        id: 'p-wax',
        name: 'Tissu wax',
        priceMinor: 2500,
        stockIn: 10,
      );
      final controller = buildController(FakeStt(transcript: 'deux tissu wax'));

      await controller.startListening();
      final hasDraft = await controller.stopAndBuildDraft();

      // Un brouillon est prêt à être confirmé...
      expect(hasDraft, isTrue);
      expect(controller.state.pendingDraft, isNotNull);
      expect(controller.state.pendingDraft!.saleType, SaleType.voice);
      expect(controller.state.pendingDraft!.lines.single.quantity, 2);

      // ...mais AUCUNE écriture n'a eu lieu (portail non franchi).
      expect(await db.select(db.sales).get(), isEmpty);
      expect(await db.select(db.stockMovements).get(), hasLength(1)); // IN seed
      expect(await db.select(db.pendingSync).get(), isEmpty);
    });

    test('la confirmation explicite persiste la Vente via le Gatekeeper',
        () async {
      await seedProduct(
        id: 'p-wax',
        name: 'Tissu wax',
        priceMinor: 2500,
        stockIn: 10,
      );
      final controller = buildController(FakeStt(transcript: 'deux tissu wax'));

      await controller.startListening();
      await controller.stopAndBuildDraft();
      final result = await controller.confirmPendingSale();

      expect(result, isNotNull);
      expect(result!.totalMinor, 5000);

      // Vente + mouvement OUT persistés, File_Sync alimentée.
      final sales = await db.select(db.sales).get();
      expect(sales, hasLength(1));
      expect(sales.single.saleType, 'VOICE');
      expect(sales.single.storeId, storeId);

      final outMovements = (await db.select(db.stockMovements).get())
          .where((m) => m.type == 'OUT')
          .toList();
      expect(outMovements, hasLength(1));
      expect(outMovements.single.quantity, 2);

      // 1 vente + 1 mouvement = 2 entrées File_Sync.
      expect(await db.select(db.pendingSync).get(), hasLength(2));

      // L'état est nettoyé et l'historique mis à jour.
      expect(controller.state.pendingDraft, isNull);
      expect(controller.state.history, hasLength(1));
    });

    test('abandonner le brouillon ne persiste rien', () async {
      await seedProduct(
        id: 'p-wax',
        name: 'Tissu wax',
        priceMinor: 2500,
        stockIn: 10,
      );
      final controller = buildController(FakeStt(transcript: 'tissu wax'));

      await controller.startListening();
      await controller.stopAndBuildDraft();
      controller.discardPendingSale();

      expect(controller.state.pendingDraft, isNull);
      expect(await db.select(db.sales).get(), isEmpty);
      expect(await db.select(db.pendingSync).get(), isEmpty);
    });
  });

  group('Avertissement de stock — non bloquant (R10.5)', () {
    test('stock insuffisant : avertissement présent mais vente enregistrable',
        () async {
      // Seulement 1 en stock, on en dicte 3.
      await seedProduct(
        id: 'p-wax',
        name: 'Tissu wax',
        priceMinor: 2500,
        stockIn: 1,
      );
      final controller = buildController(FakeStt(transcript: 'trois tissu wax'));

      await controller.startListening();
      await controller.stopAndBuildDraft();

      // Avertissement non bloquant pré-calculé sans rien persister.
      expect(controller.state.pendingShortages, hasLength(1));
      expect(controller.state.pendingShortages.single.requested, 3);
      expect(controller.state.pendingShortages.single.available, 1);
      expect(await db.select(db.sales).get(), isEmpty);

      // La vente reste possible : la confirmation enregistre malgré tout.
      final result = await controller.confirmPendingSale();
      expect(result, isNotNull);
      expect(await db.select(db.sales).get(), hasLength(1));
    });
  });

  group('Robustesse offline-first', () {
    test('produit non reconnu → message français, aucun brouillon, rien écrit',
        () async {
      await seedProduct(id: 'p-wax', name: 'Tissu wax', priceMinor: 2500);
      final controller = buildController(FakeStt(transcript: 'bonjour merci'));

      await controller.startListening();
      final hasDraft = await controller.stopAndBuildDraft();

      expect(hasDraft, isFalse);
      expect(controller.state.pendingDraft, isNull);
      expect(controller.state.message, isNotNull);
      expect(await db.select(db.sales).get(), isEmpty);
    });

    test('dictée indisponible → retour au repos avec message, sans crash',
        () async {
      await seedProduct(id: 'p-wax', name: 'Tissu wax', priceMinor: 2500);
      final controller = buildController(FakeStt(available: false));

      await controller.startListening();

      expect(controller.state.status, VoiceSaleStatus.idle);
      expect(controller.state.message, isNotNull);
    });
  });
}
