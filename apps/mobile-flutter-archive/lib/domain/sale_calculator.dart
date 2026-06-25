import 'money.dart';

/// Calcul de vente (miroir Dart du backend) — mêmes règles, mêmes résultats.
class SaleLineInput {
  const SaleLineInput({
    required this.productId,
    required this.quantity,
    required this.unitPriceMinor,
    this.lineDiscountMinor = 0,
  });

  final String productId;
  final int quantity;
  final int unitPriceMinor;
  final int lineDiscountMinor;
}

class SaleLineComputed {
  const SaleLineComputed({
    required this.productId,
    required this.quantity,
    required this.unitPriceMinor,
    required this.lineDiscountMinor,
    required this.lineTotalMinor,
  });

  final String productId;
  final int quantity;
  final int unitPriceMinor;
  final int lineDiscountMinor;
  final int lineTotalMinor;
}

class SaleComputed {
  const SaleComputed({
    required this.currency,
    required this.lines,
    required this.subtotalMinor,
    required this.discountMinor,
    required this.totalMinor,
  });

  final Currency currency;
  final List<SaleLineComputed> lines;
  final int subtotalMinor;
  final int discountMinor;
  final int totalMinor;
}

SaleComputed computeSale({
  required Currency currency,
  required List<SaleLineInput> lines,
  int discountMinor = 0,
}) {
  if (lines.isEmpty) {
    throw ArgumentError('Une vente doit contenir au moins une ligne');
  }
  if (discountMinor < 0) {
    throw ArgumentError('La remise globale doit être un entier >= 0');
  }

  var subtotal = Money.zero(currency);
  final computed = <SaleLineComputed>[];

  for (final line in lines) {
    if (line.quantity <= 0) {
      throw ArgumentError("La quantité d'une ligne doit être > 0");
    }
    if (line.unitPriceMinor < 0) {
      throw ArgumentError('Le prix unitaire doit être >= 0');
    }
    if (line.lineDiscountMinor < 0) {
      throw ArgumentError('La remise de ligne doit être >= 0');
    }
    final gross = Money.of(line.unitPriceMinor, currency).multiply(line.quantity);
    final lineTotal = gross.subtract(Money.of(line.lineDiscountMinor, currency)).clampZero();
    subtotal = subtotal.add(lineTotal);
    computed.add(
      SaleLineComputed(
        productId: line.productId,
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
        lineDiscountMinor: line.lineDiscountMinor,
        lineTotalMinor: lineTotal.amountMinor,
      ),
    );
  }

  final total = subtotal.subtract(Money.of(discountMinor, currency)).clampZero();
  return SaleComputed(
    currency: currency,
    lines: computed,
    subtotalMinor: subtotal.amountMinor,
    discountMinor: discountMinor,
    totalMinor: total.amountMinor,
  );
}
