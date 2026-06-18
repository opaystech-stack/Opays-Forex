import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/domain/sale_calculator.dart';

void main() {
  group('computeSale (parité avec le backend)', () {
    test('vente simple : 3 × 2500 = 7500', () {
      final r = computeSale(
        currency: Currency.usd,
        lines: const [SaleLineInput(productId: 'p1', quantity: 3, unitPriceMinor: 2500)],
      );
      expect(r.totalMinor, 7500);
      expect(r.lines.first.lineTotalMinor, 7500);
    });

    test('remise de ligne', () {
      final r = computeSale(
        currency: Currency.usd,
        lines: const [
          SaleLineInput(
            productId: 'p1',
            quantity: 2,
            unitPriceMinor: 1000,
            lineDiscountMinor: 300,
          ),
        ],
      );
      expect(r.totalMinor, 1700);
    });

    test('remise globale', () {
      final r = computeSale(
        currency: Currency.usd,
        lines: const [
          SaleLineInput(productId: 'p1', quantity: 1, unitPriceMinor: 5000),
          SaleLineInput(productId: 'p2', quantity: 2, unitPriceMinor: 2500),
        ],
        discountMinor: 1000,
      );
      expect(r.subtotalMinor, 10000);
      expect(r.totalMinor, 9000);
    });

    test('jamais négatif', () {
      final r = computeSale(
        currency: Currency.usd,
        lines: const [
          SaleLineInput(
            productId: 'p1',
            quantity: 1,
            unitPriceMinor: 1000,
            lineDiscountMinor: 5000,
          ),
        ],
      );
      expect(r.totalMinor, 0);
    });

    test('rejette une vente sans ligne', () {
      expect(
        () => computeSale(currency: Currency.usd, lines: const []),
        throwsArgumentError,
      );
    });
  });
}
