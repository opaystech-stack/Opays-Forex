import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/features/cold_start/data/catalog_repository.dart';
import 'package:opaysbiz/features/cold_start/data/ocr_service.dart';

/// Tests unitaires du `CatalogRepository` (R4.4 : insertion locale des produits
/// du cold-start + création des entrées File_Sync correspondantes).
///
/// Utilise une base Drift en mémoire comme Stockage_Local et le `LocalWrite`
/// existant (Gatekeeper offline-first).
void main() {
  late AppDatabase db;
  late CatalogRepository repo;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = CatalogRepository(db, LocalWrite(db));
  });

  tearDown(() async {
    await db.close();
  });

  group('confirmProducts — écriture locale (R4.4)', () {
    test('insère les produits révisés dans le Catalogue local', () async {
      final ids = await repo.confirmProducts(
        const [
          ReviewedProduct(name: 'Robe', sellingPriceMinor: 2500, sku: 'ROBE-1'),
          ReviewedProduct(name: 'Perles', sellingPriceMinor: 800),
        ],
        storeId: 'store-1',
      );

      expect(ids, hasLength(2));

      final rows = await db.select(db.products).get();
      expect(rows, hasLength(2));
      final robe = rows.firstWhere((r) => r.name == 'Robe');
      expect(robe.sku, 'ROBE-1');
      expect(robe.sellingPriceMinor, 2500);
      expect(robe.storeId, 'store-1');
    });

    test('génère un id stable et un SKU local quand ils sont absents', () async {
      final ids = await repo.confirmProducts(
        const [ReviewedProduct(name: 'Sans SKU', sellingPriceMinor: 100)],
        storeId: 'store-1',
      );

      final row = (await db.select(db.products).get()).single;
      expect(row.id, ids.single);
      expect(row.id, isNotEmpty);
      expect(row.sku, isNotEmpty);
    });

    test('réutilise l id fourni comme clé locale et de sync (idempotence)',
        () async {
      final ids = await repo.confirmProducts(
        const [
          ReviewedProduct(
            id: 'fixed-id',
            name: 'Produit',
            sellingPriceMinor: 100,
          ),
        ],
        storeId: 'store-1',
      );

      expect(ids.single, 'fixed-id');
      final pending = await db.select(db.pendingSync).get();
      expect(pending.single.recordId, 'fixed-id');
    });
  });

  group('confirmProducts — File_Sync (R4.4, Property 8)', () {
    test('crée exactement une entrée File_Sync par produit affecté', () async {
      await repo.confirmProducts(
        const [
          ReviewedProduct(name: 'A', sellingPriceMinor: 100),
          ReviewedProduct(name: 'B', sellingPriceMinor: 200),
          ReviewedProduct(name: 'C', sellingPriceMinor: 300),
        ],
        storeId: 'store-1',
      );

      final pending = await db.select(db.pendingSync).get();
      expect(pending, hasLength(3));
      // Toutes les entrées ciblent l'entité produit.
      for (final entry in pending) {
        expect(entry.entity, syncEntityWire(SyncEntity.product));
      }
      // Une entrée par enregistrement (clés de sync distinctes).
      expect(pending.map((e) => e.recordId).toSet(), hasLength(3));
    });

    test('le payload de sync porte les champs produit et la Boutique_Active',
        () async {
      await repo.confirmProducts(
        const [
          ReviewedProduct(
            id: 'p1',
            name: 'Robe',
            sellingPriceMinor: 2500,
            currency: 'CDF',
            category: 'Vetements',
            sku: 'ROBE-1',
          ),
        ],
        storeId: 'store-42',
      );

      final entry = (await db.select(db.pendingSync).get()).single;
      expect(entry.recordId, 'p1');
      expect(entry.payloadJson, contains('"name":"Robe"'));
      expect(entry.payloadJson, contains('"sellingPriceMinor":2500'));
      expect(entry.payloadJson, contains('"currency":"CDF"'));
      expect(entry.payloadJson, contains('"storeId":"store-42"'));
      expect(entry.payloadJson, contains('"sku":"ROBE-1"'));
    });
  });

  group('confirmProducts — cas limites', () {
    test('liste vide = no-op (aucune écriture, aucune entrée File_Sync)',
        () async {
      final ids = await repo.confirmProducts(const [], storeId: 'store-1');

      expect(ids, isEmpty);
      expect(await db.select(db.products).get(), isEmpty);
      expect(await db.select(db.pendingSync).get(), isEmpty);
    });
  });

  group('ReviewedProduct.fromOcrLine', () {
    test('mappe une ligne OCR vers un produit révisable', () {
      const line = OcrInvoiceLine(
        label: 'Tissu wax',
        quantity: 10,
        unitPriceMinor: 1500,
        lineTotalMinor: 15000,
      );

      final product = ReviewedProduct.fromOcrLine(line, currency: 'CDF');
      expect(product.name, 'Tissu wax');
      expect(product.sellingPriceMinor, 1500);
      expect(product.currency, 'CDF');
    });
  });
}
