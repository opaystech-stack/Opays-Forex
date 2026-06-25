import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/customers/domain/walk_in_customer.dart';

SaleDraft _draft({String? customerId}) => SaleDraft(
      lines: const [
        CartLine(
          productId: 'p1',
          name: 'Pagne',
          unitPriceMinor: 2500,
          quantity: 2,
        ),
      ],
      currency: Currency.usd,
      saleType: SaleType.manual,
      customerId: customerId,
    );

void main() {
  group('WalkInCustomer (Client_Passage — R13.3)', () {
    test('libellé français du Client_Passage', () {
      expect(WalkInCustomer.displayName, 'Client de passage');
    });

    test("le marqueur canonique d'attribution est l'absence de fiche", () {
      expect(WalkInCustomer.customerId, isNull);
    });

    group('isWalkIn', () {
      test('null est un Client_Passage', () {
        expect(WalkInCustomer.isWalkIn(null), isTrue);
      });

      test('chaîne vide ou espaces est un Client_Passage', () {
        expect(WalkInCustomer.isWalkIn(''), isTrue);
        expect(WalkInCustomer.isWalkIn('   '), isTrue);
      });

      test("un identifiant de fiche n'est pas un Client_Passage", () {
        expect(WalkInCustomer.isWalkIn('cust-123'), isFalse);
      });
    });

    group('isWalkInSale', () {
      test('vente sans customerId attribuée au Client_Passage', () {
        expect(WalkInCustomer.isWalkInSale(_draft()), isTrue);
      });

      test('vente avec customerId enregistré non Client_Passage', () {
        expect(
          WalkInCustomer.isWalkInSale(_draft(customerId: 'cust-123')),
          isFalse,
        );
      });
    });

    group('attribute', () {
      test('efface le customerId pour attribuer au Client_Passage', () {
        final attributed =
            WalkInCustomer.attribute(_draft(customerId: 'cust-123'));
        expect(attributed.customerId, isNull);
        expect(WalkInCustomer.isWalkInSale(attributed), isTrue);
      });

      test('préserve les lignes et les autres champs de la vente', () {
        final original = _draft(customerId: 'cust-123');
        final attributed = WalkInCustomer.attribute(original);
        expect(attributed.lines, original.lines);
        expect(attributed.currency, original.currency);
        expect(attributed.saleType, original.saleType);
        expect(attributed.discountMinor, original.discountMinor);
      });

      test('idempotent : un brouillon déjà Client_Passage est inchangé', () {
        final original = _draft();
        final attributed = WalkInCustomer.attribute(original);
        expect(identical(attributed, original), isTrue);
        expect(attributed.customerId, isNull);
      });
    });
  });
}
