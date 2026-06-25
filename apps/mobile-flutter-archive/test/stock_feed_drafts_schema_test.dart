import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/db/json_converters.dart';

/// Tests unitaires du schéma Drift étendu (tâche 2.2) : table
/// [StockFeedDrafts], extension [CommerceProfile] (logoPath + documentRefsJson)
/// et robustesse des convertisseurs JSON typés (fail-safe, aucun cast non
/// vérifié). Stockage_Local en mémoire — aucune dépendance réseau.
void main() {
  late AppDatabase db;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
  });

  tearDown(() async {
    await db.close();
  });

  group('StockFeedDrafts', () {
    test("round-trip d'un brouillon avec articles via le convertisseur",
        () async {
      final createdAt = DateTime.utc(2024, 1, 2, 3, 4, 5);
      const items = [
        StockFeedDraftItem(
          label: 'Perles rouges',
          quantity: 12,
          currency: 'USD',
          unitCostMinor: 1500,
          productId: 'prod-1',
        ),
        StockFeedDraftItem(
          label: 'Fil nylon',
          quantity: 3,
          currency: 'CDF',
        ),
      ];

      await db.into(db.stockFeedDrafts).insert(
            StockFeedDraftsCompanion.insert(
              id: 'draft-1',
              storeId: const Value('store-a'),
              itemsJson: const Value(items),
              source: 'MOBILE',
              createdAt: createdAt,
            ),
          );

      final row = await (db.select(db.stockFeedDrafts)
            ..where((t) => t.id.equals('draft-1')))
          .getSingle();

      expect(row.storeId, 'store-a'); // store_id présent pour le cloisonnement
      expect(row.source, 'MOBILE');
      expect(row.createdAt.isAtSameMomentAs(createdAt), isTrue);
      expect(row.itemsJson, items);
      expect(row.itemsJson.first.unitCostMinor, 1500);
      expect(row.itemsJson[1].unitCostMinor, isNull);
      expect(row.itemsJson[1].productId, isNull);
    });

    test('itemsJson par défaut est une liste vide', () async {
      await db.into(db.stockFeedDrafts).insert(
            StockFeedDraftsCompanion.insert(
              id: 'draft-empty',
              source: 'WHATSAPP',
              createdAt: DateTime.utc(2024),
            ),
          );

      final row = await (db.select(db.stockFeedDrafts)
            ..where((t) => t.id.equals('draft-empty')))
          .getSingle();

      expect(row.storeId, '');
      expect(row.itemsJson, isEmpty);
    });
  });

  group('CommerceProfile (extension onboarding)', () {
    test('round-trip logoPath + documentRefsJson', () async {
      await db.into(db.commerceProfile).insert(
            CommerceProfileCompanion.insert(
              id: 'profile-1',
              businessType: 'textile',
              employeeCountBand: '1-5',
              logoPath: const Value('/data/logo.png'),
              documentRefsJson: const Value(['doc-a', 'doc-b']),
              updatedAt: DateTime.utc(2024, 6),
            ),
          );

      final row = await (db.select(db.commerceProfile)
            ..where((t) => t.id.equals('profile-1')))
          .getSingle();

      expect(row.logoPath, '/data/logo.png');
      expect(row.documentRefsJson, ['doc-a', 'doc-b']);
    });

    test('valeurs par défaut : logoPath null, documentRefsJson vide', () async {
      await db.into(db.commerceProfile).insert(
            CommerceProfileCompanion.insert(
              id: 'profile-2',
              businessType: 'perles',
              employeeCountBand: '6-20',
              updatedAt: DateTime.utc(2024, 6, 2),
            ),
          );

      final row = await (db.select(db.commerceProfile)
            ..where((t) => t.id.equals('profile-2')))
          .getSingle();

      expect(row.logoPath, isNull);
      expect(row.documentRefsJson, isEmpty);
    });
  });

  group('Robustesse des convertisseurs (fail-safe)', () {
    const itemsConverter = StockFeedItemsConverter();
    const refsConverter = DocumentRefsConverter();

    test('itemsJson : JSON corrompu retombe sur une liste vide', () {
      expect(itemsConverter.fromSql('not json {['), isEmpty);
      expect(itemsConverter.fromSql(''), isEmpty);
      expect(itemsConverter.fromSql('  '), isEmpty);
    });

    test('itemsJson : non-liste ou entrées invalides ignorées sans planter', () {
      expect(itemsConverter.fromSql('{"label":"x"}'), isEmpty); // objet, pas liste
      // Mélange d'entrées valides et invalides : seules les valides survivent.
      final parsed = itemsConverter.fromSql(
        '[{"label":"Bon","quantity":2,"currency":"USD"},'
        '{"quantity":5},' // pas de label -> ignoré
        '"bruit",' // type inattendu -> ignoré
        '{"label":"  ","quantity":1}]', // label vide -> ignoré
      );
      expect(parsed, hasLength(1));
      expect(parsed.single.label, 'Bon');
      expect(parsed.single.quantity, 2);
    });

    test('itemsJson : coercition sûre de quantity/unitCostMinor', () {
      final parsed = itemsConverter.fromSql(
        '[{"label":"X","quantity":"7","currency":"USD","unitCostMinor":3000}]',
      );
      expect(parsed.single.quantity, 7); // string numérique coercée
      expect(parsed.single.unitCostMinor, 3000);
    });

    test('documentRefsJson : robustesse et filtrage des chaînes vides', () {
      expect(refsConverter.fromSql('garbage'), isEmpty);
      expect(refsConverter.fromSql('{"a":1}'), isEmpty);
      expect(refsConverter.fromSql('["a","",123,"b"]'), ['a', 'b']);
    });

    test('toSql/fromSql : round-trip stable', () {
      const items = [
        StockFeedDraftItem(label: 'A', quantity: 1, currency: 'USD'),
      ];
      expect(itemsConverter.fromSql(itemsConverter.toSql(items)), items);
      expect(refsConverter.fromSql(refsConverter.toSql(['x', 'y'])), ['x', 'y']);
    });
  });
}
