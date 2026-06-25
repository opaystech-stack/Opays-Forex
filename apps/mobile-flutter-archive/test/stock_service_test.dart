import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/entities/stock_movement.dart';
import 'package:opaysbiz/features/pos/domain/stock_service.dart';

void main() {
  final now = DateTime(2024);

  group('StockService.decrement (R10.2)', () {
    test('décrémente de la quantité vendue', () {
      expect(StockService.decrement(10, 3), 7);
    });

    test('peut devenir négatif en cas de survente (décrément exact, non plafonné)', () {
      expect(StockService.decrement(2, 5), -3);
    });

    test('rejette une quantité vendue ≤ 0', () {
      expect(() => StockService.decrement(10, 0), throwsArgumentError);
      expect(() => StockService.decrement(10, -1), throwsArgumentError);
    });
  });

  group('StockService.isInsufficient (R10.5)', () {
    test('insuffisant quand vendu > disponible', () {
      expect(StockService.isInsufficient(2, 5), isTrue);
    });

    test('suffisant quand vendu ≤ disponible', () {
      expect(StockService.isInsufficient(5, 5), isFalse);
      expect(StockService.isInsufficient(10, 3), isFalse);
    });
  });

  group('StockService.applyDecrement', () {
    test('décrémente chaque produit et génère un mouvement outbound (R10.2)', () {
      final result = StockService.applyDecrement(
        currentQuantities: {'p1': 10, 'p2': 4},
        lines: const [
          StockDecrementLine(productId: 'p1', quantity: 3),
          StockDecrementLine(productId: 'p2', quantity: 1),
        ],
        now: now,
        saleId: 's1',
      );

      expect(result.updatedQuantities['p1'], 7);
      expect(result.updatedQuantities['p2'], 3);
      expect(result.movements, hasLength(2));
      expect(
        result.movements.every((m) => m.type == StockMovementType.outbound),
        isTrue,
      );
      expect(result.movements.every((m) => m.saleId == 's1'), isTrue);
      expect(result.hasShortage, isFalse);
    });

    test('signale un stock insuffisant SANS bloquer le décrément (R10.5)', () {
      final result = StockService.applyDecrement(
        currentQuantities: {'p1': 2},
        lines: const [StockDecrementLine(productId: 'p1', quantity: 5)],
        now: now,
        saleId: 's1',
      );

      // Décrément appliqué malgré l'insuffisance.
      expect(result.updatedQuantities['p1'], -3);
      expect(result.movements, hasLength(1));
      // Avertissement émis.
      expect(result.hasShortage, isTrue);
      expect(result.shortages.single.productId, 'p1');
      expect(result.shortages.single.requested, 5);
      expect(result.shortages.single.available, 2);
      expect(result.shortages.single.shortfall, 3);
    });

    test('produit absent traité comme stock 0 et signalé insuffisant', () {
      final result = StockService.applyDecrement(
        currentQuantities: const {},
        lines: const [StockDecrementLine(productId: 'pX', quantity: 2)],
        now: now,
      );

      expect(result.updatedQuantities['pX'], -2);
      expect(result.hasShortage, isTrue);
      expect(result.shortages.single.available, 0);
    });

    test('cumule plusieurs lignes du même produit', () {
      final result = StockService.applyDecrement(
        currentQuantities: {'p1': 10},
        lines: const [
          StockDecrementLine(productId: 'p1', quantity: 3),
          StockDecrementLine(productId: 'p1', quantity: 4),
        ],
        now: now,
      );

      expect(result.updatedQuantities['p1'], 3);
      expect(result.movements, hasLength(2));
    });

    test('réutilise le movementId fourni (idempotence File_Sync)', () {
      final result = StockService.applyDecrement(
        currentQuantities: {'p1': 10},
        lines: const [
          StockDecrementLine(productId: 'p1', quantity: 1, movementId: 'mv-fixed'),
        ],
        now: now,
      );

      expect(result.movements.single.id, 'mv-fixed');
    });

    test('rejette une liste vide', () {
      expect(
        () => StockService.applyDecrement(
          currentQuantities: const {},
          lines: const [],
          now: now,
        ),
        throwsArgumentError,
      );
    });
  });
}
