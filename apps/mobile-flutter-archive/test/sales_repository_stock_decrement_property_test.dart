import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 9.
///
/// **Property 9 : Décrément immédiat du stock et mouvement enfilé.**
/// Pour toute vente enregistrée, la quantité en stock local de chaque produit
/// vendu diminue exactement de la quantité vendue, un mouvement de stock
/// correspondant est créé, et la vente comme le mouvement sont ajoutés à la
/// File_Sync — y compris lorsque le stock est insuffisant.
///
/// **Validates: Requirements 10.2, 10.3**
///
/// Cible sous test : [SalesRepository.commitConfirmedSale] (couche `data`,
/// offline-first) appuyé sur `StockService` (couche `domain`). La base Drift est
/// instanciée **en mémoire** et recréée à chaque itération pour garantir
/// l'isolation entre exécutions de la propriété.
///
/// Le stock local n'a pas de colonne dédiée : il est dérivé de la somme des
/// `StockMovements` (`IN` ajoute, `OUT` retranche). L'insertion d'un mouvement
/// `OUT` par produit vendu EST donc le décrément immédiat (R10.2). Les paniers
/// générés couvrent volontairement des stocks initiaux parfois inférieurs à la
/// quantité vendue afin d'exercer le cas « stock insuffisant » (R10.3, R10.5).
///
/// Implémentation PBT : `glados` (100 itérations via `ExploreConfig`).

/// Spécification d'une ligne de panier générée (quantité vendue, stock initial,
/// prix unitaire). Le `productId` est attribué par position pour garantir
/// l'unicité (un mouvement `OUT` par produit vendu).
class _LineSpec {
  const _LineSpec({
    required this.quantity,
    required this.initialStock,
    required this.unitPriceMinor,
  });

  final int quantity;
  final int initialStock;
  final int unitPriceMinor;

  @override
  String toString() =>
      '_LineSpec(qty: $quantity, stock: $initialStock, price: $unitPriceMinor)';
}

extension _SaleAny on Any {
  /// Génère une ligne de panier arbitraire :
  /// - `quantity` ∈ [1, 50] (une vente cède au moins une unité) ;
  /// - `initialStock` ∈ [0, 59] (parfois < quantité ⇒ stock insuffisant) ;
  /// - `unitPriceMinor` ∈ [0, 99999] (entier, jamais négatif).
  Generator<_LineSpec> get saleLineSpec => positiveInt.bind(
        (q) => positiveInt.bind(
          (s) => positiveInt.map(
            (p) => _LineSpec(
              quantity: (q % 50) + 1,
              initialStock: s % 60,
              unitPriceMinor: p % 100000,
            ),
          ),
        ),
      );

  /// Panier non vide (au moins une ligne, invariant de [SaleDraft]).
  Generator<List<_LineSpec>> get cart => nonEmptyList(saleLineSpec);
}

void main() {
  Glados<List<_LineSpec>>(
    any.cart,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test(
    'Feature: mobile-merchant-suite, Property 9',
    (specs) async {
      final db = AppDatabase(NativeDatabase.memory());
      try {
        final repo = SalesRepository(db, LocalWrite(db));
        final now = DateTime.now().toUtc();

        // Construit le panier avec des productId uniques + amorce le stock
        // initial via des mouvements `IN` (source de vérité du stock local).
        final lines = <CartLine>[];
        final initialStock = <String, int>{};
        for (var i = 0; i < specs.length; i++) {
          final productId = 'prod-$i';
          final spec = specs[i];
          lines.add(
            CartLine(
              productId: productId,
              name: 'Produit $i',
              unitPriceMinor: spec.unitPriceMinor,
              quantity: spec.quantity,
            ),
          );
          initialStock[productId] = spec.initialStock;
          if (spec.initialStock > 0) {
            await db.into(db.stockMovements).insert(
                  StockMovementsCompanion.insert(
                    id: 'seed-$productId',
                    productId: productId,
                    type: 'IN',
                    quantity: spec.initialStock,
                    createdAt: now,
                  ),
                );
          }
        }

        final draft = SaleDraft(
          lines: lines,
          currency: Currency.usd,
          saleType: SaleType.manual,
        );

        final result = await repo.commitConfirmedSale(
          draft,
          tenantId: 'tenant-1',
          storeId: 'store-a',
        );

        // Quantités en stock APRÈS la vente, dérivées des mouvements locaux.
        final movements = await db.select(db.stockMovements).get();
        final quantityAfter = <String, int>{};
        for (final movement in movements) {
          final delta =
              movement.type == 'OUT' ? -movement.quantity : movement.quantity;
          quantityAfter[movement.productId] =
              (quantityAfter[movement.productId] ?? 0) + delta;
        }

        final outMovements =
            movements.where((m) => m.type == 'OUT').toList(growable: false);

        // Un mouvement `OUT` exactement par produit vendu (R10.3).
        expect(outMovements, hasLength(specs.length));

        for (var i = 0; i < specs.length; i++) {
          final productId = 'prod-$i';
          final spec = specs[i];

          // Décrément immédiat EXACT de la quantité vendue — y compris si le
          // stock initial était insuffisant (le résultat peut être négatif,
          // R10.2 : décrément sans plafonnement).
          expect(
            quantityAfter[productId],
            initialStock[productId]! - spec.quantity,
          );

          // Mouvement de stock correspondant : un seul `OUT`, bonne quantité,
          // rattaché à la vente.
          final productOut =
              outMovements.where((m) => m.productId == productId).toList();
          expect(productOut, hasLength(1));
          expect(productOut.single.quantity, spec.quantity);
          expect(productOut.single.saleId, result.saleId);
        }

        // File_Sync : exactement une entrée pour la vente + une par mouvement,
        // ajoutées même en cas de stock insuffisant (R10.3).
        final pending = await db.select(db.pendingSync).get();
        final saleEntries =
            pending.where((e) => e.entity == 'sale').toList(growable: false);
        final movementEntries = pending
            .where((e) => e.entity == 'stock_movement')
            .toList(growable: false);

        expect(saleEntries, hasLength(1));
        expect(saleEntries.single.recordId, result.saleId);
        expect(movementEntries, hasLength(specs.length));
      } finally {
        await db.close();
      }
    },
  );
}
