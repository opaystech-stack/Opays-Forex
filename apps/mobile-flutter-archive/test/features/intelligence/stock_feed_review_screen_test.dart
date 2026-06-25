import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_review_controller.dart';
import 'package:opaysbiz/features/intelligence/data/stock_feed_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';
import 'package:opaysbiz/features/intelligence/presentation/stock_feed_review_screen.dart';

/// Widget tests — Tâche 9.2 : écran de révision OCR + fuzzy match.
///
/// Couvre : articles éditables (R11.1), proposition de Fuzzy_Match dont
/// l'acceptation rattache au produit (R11.2/R11.3), blocage de la validation
/// tant qu'un `unitCostMinor` manque puis activation une fois renseigné (R11.4),
/// et délégation de la validation au [StockFeedRepository] (R11.5). Charte teal
/// et libellés FR (R17.1/R17.2/R17.5).

/// Repository enregistrant les appels à `validateAndCommit` (sans I/O réelle).
class _RecordingStockFeedRepository extends StockFeedRepository {
  _RecordingStockFeedRepository(super.db, super.localWrite);

  final List<BrouillonAlimentation> commits = <BrouillonAlimentation>[];

  @override
  Future<StockFeedCommitResult> validateAndCommit(
    BrouillonAlimentation draft, {
    required String tenantId,
  }) async {
    commits.add(draft);
    return StockFeedCommitResult(
      storeId: draft.storeId,
      movements: const [],
      updatedQuantities: const {},
    );
  }
}

/// Source de Catalogue factice retournant des [Product] fixes.
class _FakeCatalogueSource implements ReviewCatalogueSource {
  _FakeCatalogueSource(this.products);

  final List<Product> products;

  @override
  Future<List<Product>> productsForStore(String storeId) async => products;
}

Product _product(String id, String name) => Product(
      id: id,
      sku: 'sku-$id',
      name: name,
      sellingPriceMinor: 1000,
      currency: 'USD',
      lowStockThreshold: 0,
      storeId: 'store-1',
      updatedAt: DateTime.utc(2024),
    );

BrouillonAlimentation _draft(List<ExtractedItem> items) =>
    BrouillonAlimentation(id: 'draft-1', storeId: 'store-1', items: items);

Future<_RecordingStockFeedRepository> _pump(
  WidgetTester tester, {
  required BrouillonAlimentation draft,
  List<Product> catalogue = const [],
}) async {
  final db = AppDatabase(NativeDatabase.memory());
  addTearDown(db.close);
  final repo = _RecordingStockFeedRepository(db, LocalWrite(db));

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        stockFeedRepositoryProvider.overrideWithValue(repo),
        reviewCatalogueSourceProvider
            .overrideWithValue(_FakeCatalogueSource(catalogue)),
        stockFeedAttributionProvider.overrideWithValue(
          (tenantId: 'tenant-1', storeId: 'store-1'),
        ),
      ],
      child: MaterialApp(
        home: StockFeedReviewScreen(draft: draft),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

bool _isCommitEnabled(WidgetTester tester) {
  final button = tester.widget<FilledButton>(
    find.byKey(const Key('review_commit_button')),
  );
  return button.onPressed != null;
}

void main() {
  group('StockFeedReviewScreen', () {
    testWidgets('R11.1 — affiche chaque article de façon éditable', (
      tester,
    ) async {
      await _pump(
        tester,
        draft: _draft([
          const ExtractedItem(label: 'Coca', quantity: 2),
          const ExtractedItem(label: 'Pain', quantity: 5),
        ]),
      );

      expect(find.byKey(const Key('item_label_0')), findsOneWidget);
      expect(find.byKey(const Key('item_quantity_0')), findsOneWidget);
      expect(find.byKey(const Key('item_cost_0')), findsOneWidget);
      expect(find.byKey(const Key('item_label_1')), findsOneWidget);
    });

    testWidgets(
        'R11.2/R11.3 — accepter une suggestion rattache l’article au produit',
        (tester) async {
      await _pump(
        tester,
        draft: _draft([
          const ExtractedItem(
            label: 'coca cola',
            quantity: 2,
          ),
        ]),
        catalogue: [
          _product('p1', 'Coca Cola 1L'),
          _product('p2', 'Eau minérale 50cl'),
        ],
      );

      // Une suggestion issue du catalogue est proposée (R11.2).
      final suggestion = find.byKey(const Key('suggestion_0_p1'));
      expect(suggestion, findsOneWidget);

      await tester.tap(suggestion);
      await tester.pumpAndSettle();

      // L'article est rattaché au produit existant (R11.3).
      expect(find.text('Rattaché au produit du catalogue'), findsOneWidget);
      expect(find.byKey(const Key('suggestion_0_p1')), findsNothing);
    });

    testWidgets(
        'R11.4 — validation bloquée sans coût, activée une fois le coût saisi',
        (tester) async {
      await _pump(
        tester,
        draft: _draft([
          const ExtractedItem(label: 'Coca', quantity: 2),
        ]),
      );

      // Coût manquant ⇒ bouton désactivé + indice FR (R11.4).
      expect(_isCommitEnabled(tester), isFalse);
      expect(find.byKey(const Key('review_validation_hint')), findsOneWidget);

      // Saisie d'un coût unitaire valide (unités mineures) ⇒ activation.
      await tester.enterText(find.byKey(const Key('item_cost_0')), '150');
      await tester.pumpAndSettle();

      expect(_isCommitEnabled(tester), isTrue);
    });

    testWidgets('R11.5 — valider délègue au StockFeedRepository', (
      tester,
    ) async {
      final repo = await _pump(
        tester,
        draft: _draft([
          ExtractedItem(
            label: 'Coca',
            quantity: 2,
            unitCost: Money.of(150, Currency.usd),
          ),
        ]),
      );

      expect(_isCommitEnabled(tester), isTrue);

      await tester.tap(find.byKey(const Key('review_commit_button')));
      await tester.pumpAndSettle();

      expect(repo.commits, hasLength(1));
      expect(repo.commits.single.items.single.label, 'Coca');
    });
  });
}
