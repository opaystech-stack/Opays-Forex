import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/data/stock_feed_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';

/// Test de propriété (PBT) — Feature: intelligent-stock-rag-ocr, Property 14.
///
/// **Property 14 : Validation du stock IN — quantité, coût et Money.**
/// Pour TOUT Brouillon_Alimentation validé, la validation aboutit **si et
/// seulement si** chaque Article_Extrait possède un `unitCostMinor` renseigné ;
/// lorsqu'elle aboutit, chaque Article_Extrait crée un Mouvement_Stock_IN dans
/// le Stockage_Local pour la Boutique_Active qui **augmente la quantité du
/// produit de exactement la quantité de l'article**, ajoute une entrée à la
/// File_Sync, et représente `unitCostMinor` en Money (entier d'unités mineures,
/// jamais négatif ni flottant).
///
/// **Validates: Requirements 10.3, 11.4, 11.5, 11.6, 14.6, 18.3**
///
/// Cible sous test : [StockFeedRepository.validateAndCommit] (couche `data`,
/// local-first) — `lib/features/intelligence/data/stock_feed_repository.dart`.
/// Le Stockage_Local est une base Drift **en mémoire** ([NativeDatabase.memory])
/// : aucune dépendance réseau. La quantité d'un produit est la somme de ses
/// mouvements (`IN` ajoute), donc l'insertion d'un mouvement `IN` de quantité
/// `q` augmente la quantité de exactement `q`.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via [ExploreConfig]).
///
/// ## Stratégie de génération (générateur intelligent)
/// Chaque article génère : une quantité strictement positive, un coût unitaire
/// **présent ou absent** (≈ 1 chance sur 5 d'être absent, pour éprouver les deux
/// branches du « si et seulement si »), une valeur de coût en unités mineures
/// (entier ≥ 0), une devise dérivée, et un stock initial arbitraire (pour
/// vérifier l'**augmentation** et non une valeur absolue). L'oracle
/// (`allHaveCost`) est calculé indépendamment de l'implémentation.

/// Spécification d'un article généré.
class _ItemSpec {
  const _ItemSpec({
    required this.quantity,
    required this.hasCost,
    required this.costMinor,
    required this.initialStock,
  });

  final int quantity;
  final bool hasCost;
  final int costMinor;
  final int initialStock;
}

/// Générateur d'un article couvrant coût présent/absent et stock initial varié.
Generator<_ItemSpec> _itemGen() => any.combine2(
      any.intInRange(1, 500), // quantité strictement positive
      any.combine2(
        any.intInRange(0, 5), // 0 ⇒ coût absent (1/5) ; 1..4 ⇒ coût présent
        any.combine2(
          any.intInRange(0, 1000001), // coût en unités mineures (≥ 0)
          any.intInRange(0, 200), // stock initial
          (int cost, int stock) => (cost, stock),
        ),
        (int variant, (int, int) cs) => (variant, cs),
      ),
      (int qty, (int, (int, int)) rest) {
        final variant = rest.$1;
        final cost = rest.$2.$1;
        final stock = rest.$2.$2;
        return _ItemSpec(
          quantity: qty,
          hasCost: variant != 0,
          costMinor: cost,
          initialStock: stock,
        );
      },
    );

/// Cas complet : identifiant de brouillon + liste d'articles.
class _DraftCase {
  const _DraftCase(this.draftId, this.specs);

  final String draftId;
  final List<_ItemSpec> specs;
}

Generator<_DraftCase> _draftCaseGen() => any.combine2(
      any.nonEmptyLetterOrDigits,
      any.list(_itemGen()),
      _DraftCase.new,
    );

void main() {
  const tenantId = 'tenant-1';
  const storeId = 'store-1';

  Glados<_DraftCase>(
    _draftCaseGen(),
    ExploreConfig(numRuns: 150),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 14 — la validation aboutit '
    'ssi chaque article a un unitCostMinor ; chaque article crée un '
    'Mouvement_Stock_IN augmentant la quantité de exactement la quantité de '
    "l'article, enfile File_Sync, unitCostMinor en Money entier non négatif "
    '(Validates: Requirements 10.3, 11.4, 11.5, 11.6, 14.6, 18.3)',
    (_DraftCase c) async {
      final db = AppDatabase(NativeDatabase.memory());
      try {
        final repo = StockFeedRepository(db, LocalWrite(db));
        final seedAt = DateTime.utc(2024, 5, 6);

        // Construit les articles (produit unique par index) + sème le stock
        // initial via des mouvements IN insérés directement (hors File_Sync).
        final items = <ExtractedItem>[];
        final productIds = <String>[];
        final currencies = <Currency>[];
        for (var i = 0; i < c.specs.length; i++) {
          final s = c.specs[i];
          final productId = 'prod-${c.draftId}-$i';
          final currency =
              Currency.values[s.costMinor % Currency.values.length];
          productIds.add(productId);
          currencies.add(currency);
          items.add(
            ExtractedItem(
              label: 'lbl-$i',
              quantity: s.quantity,
              unitCost: s.hasCost ? Money.of(s.costMinor, currency) : null,
              matchedProductId: productId,
            ),
          );
          if (s.initialStock > 0) {
            await db.into(db.stockMovements).insert(
                  StockMovementsCompanion.insert(
                    id: 'seed-${c.draftId}-$i',
                    productId: productId,
                    type: 'IN',
                    quantity: s.initialStock,
                    reason: const Value('seed'),
                    createdAt: seedAt,
                  ),
                );
          }
        }

        final draft = BrouillonAlimentation(
          id: c.draftId,
          storeId: storeId,
          items: items,
        );

        // Oracle indépendant : la validation doit aboutir ssi le brouillon est
        // non vide ET chaque article a un coût unitaire.
        final allHaveCost =
            items.isNotEmpty && items.every((item) => item.unitCost != null);

        if (allHaveCost) {
          final result = await repo.validateAndCommit(draft, tenantId: tenantId);

          // Un Mouvement_Stock_IN par article.
          expect(result.movements.length, items.length);
          expect(result.storeId, storeId);

          // Exactement une entrée File_Sync par mouvement (1 par article).
          final pending = await db.select(db.pendingSync).get();
          expect(pending.length, items.length);

          for (var i = 0; i < items.length; i++) {
            final item = items[i];
            final productId = productIds[i];
            final movementId = 'mv-in-${c.draftId}-$i';

            // Le mouvement IN existe, unique, attribué au bon produit.
            final rows = await (db.select(db.stockMovements)
                  ..where((t) => t.id.equals(movementId)))
                .get();
            expect(rows.length, 1);
            final row = rows.single;
            expect(row.type, 'IN');
            expect(row.productId, productId);
            expect(row.quantity, item.quantity);

            // unitCostMinor en Money : entier d'unités mineures, jamais négatif.
            expect(row.unitCostMinor, item.unitCost!.amountMinor);
            expect(row.unitCostMinor, isNotNull);
            expect(row.unitCostMinor! >= 0, isTrue);

            // Augmentation EXACTE de la quantité du produit (stock initial + q).
            final quantity = await _productQuantity(db, productId);
            expect(quantity, c.specs[i].initialStock + item.quantity);
            expect(
              result.updatedQuantities[productId],
              c.specs[i].initialStock + item.quantity,
            );

            // Le payload File_Sync porte le coût entier + devise + scope.
            final entry =
                pending.firstWhere((p) => p.recordId == movementId);
            expect(entry.entity, 'stock_movement');
            expect(
              entry.payloadJson,
              contains('"unitCostMinor":${item.unitCost!.amountMinor}'),
            );
            expect(
              entry.payloadJson,
              contains('"currency":"${currencyCode(currencies[i])}"'),
            );
            expect(entry.payloadJson, contains('"storeId":"$storeId"'));
            expect(entry.payloadJson, contains('"tenantId":"$tenantId"'));
          }
        } else {
          // Coût manquant (ou brouillon vide) ⇒ validation bloquée (R11.4),
          // SANS aucune écriture locale ni entrée File_Sync.
          await expectLater(
            repo.validateAndCommit(draft, tenantId: tenantId),
            throwsA(isA<StockFeedValidationException>()),
          );

          final feedRows = await (db.select(db.stockMovements)
                ..where((t) => t.reason.equals('stock-feed:mobile')))
              .get();
          expect(feedRows, isEmpty);

          final pending = await db.select(db.pendingSync).get();
          expect(pending, isEmpty);
        }
      } finally {
        await db.close();
      }
    },
  );
}

/// Quantité courante d'un produit = somme des mouvements (`IN`/`ADJUSTMENT`
/// ajoutent, `OUT` retranche).
Future<int> _productQuantity(AppDatabase db, String productId) async {
  final rows = await (db.select(db.stockMovements)
        ..where((t) => t.productId.equals(productId)))
      .get();
  var total = 0;
  for (final row in rows) {
    total += row.type == 'OUT' ? -row.quantity : row.quantity;
  }
  return total;
}
