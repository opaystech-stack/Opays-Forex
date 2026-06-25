import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/entities/credit.dart';
import 'package:opaysbiz/domain/entities/credit_payment.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';

CreditPayment _payment(int amountMinor, {Currency currency = Currency.usd}) {
  return CreditPayment(
    id: 'pay-$amountMinor',
    creditId: 'c1',
    amountMinor: amountMinor,
    currency: currency,
    createdAt: DateTime(2024),
  );
}

Credit _credit(int principalMinor, List<CreditPayment> payments) {
  return Credit(
    id: 'c1',
    customerId: 'cust1',
    storeId: 'store1',
    principalMinor: principalMinor,
    currency: Currency.usd,
    createdAt: DateTime(2024),
    updatedAt: DateTime(2024),
    payments: payments,
  );
}

void main() {
  group('CreditMath.validatePrincipal (R14.3)', () {
    test('accepte un montant strictement positif', () {
      expect(() => CreditMath.validatePrincipal(1), returnsNormally);
      expect(() => CreditMath.validatePrincipal(100000), returnsNormally);
    });

    test('rejette un montant nul', () {
      expect(
        () => CreditMath.validatePrincipal(0),
        throwsA(isA<CreditMathException>()),
      );
    });

    test('rejette un montant négatif', () {
      expect(
        () => CreditMath.validatePrincipal(-500),
        throwsA(isA<CreditMathException>()),
      );
    });
  });

  group('CreditMath solde restant (R15.4)', () {
    test('solde = principal − somme des remboursements', () {
      final credit = _credit(10000, [_payment(3000), _payment(2000)]);
      expect(CreditMath.balanceOf(credit), 5000);
    });

    test('solde plein sans remboursement', () {
      final credit = _credit(10000, const []);
      expect(CreditMath.balanceOf(credit), 10000);
    });

    test('solde nul lorsque tout est remboursé', () {
      final credit = _credit(10000, [_payment(10000)]);
      expect(CreditMath.balanceOf(credit), 0);
    });

    test('remainingBalanceMinor direct', () {
      expect(
        CreditMath.remainingBalanceMinor(principalMinor: 8000, paidMinor: 3000),
        5000,
      );
    });

    test('incohérence de devise rejetée', () {
      expect(
        () => CreditMath.totalPaidMinor(
          [_payment(1000, currency: Currency.cdf)],
          currency: Currency.usd,
        ),
        throwsA(isA<CreditMathException>()),
      );
    });
  });

  group('CreditMath statut', () {
    test('OPEN sans remboursement', () {
      expect(
        CreditMath.statusOf(principalMinor: 10000, paidMinor: 0),
        CreditStatus.open,
      );
    });

    test('PARTIAL remboursement partiel', () {
      expect(
        CreditMath.statusOf(principalMinor: 10000, paidMinor: 4000),
        CreditStatus.partial,
      );
    });

    test('PAID remboursement intégral', () {
      expect(
        CreditMath.statusOf(principalMinor: 10000, paidMinor: 10000),
        CreditStatus.paid,
      );
    });
  });

  group('CreditMath.validateRepayment (R15.5)', () {
    test('accepte un remboursement ≤ solde restant', () {
      expect(
        () => CreditMath.validateRepayment(remainingMinor: 5000, amountMinor: 5000),
        returnsNormally,
      );
      expect(
        () => CreditMath.validateRepayment(remainingMinor: 5000, amountMinor: 1),
        returnsNormally,
      );
    });

    test('rejette un remboursement supérieur au solde restant', () {
      expect(
        () => CreditMath.validateRepayment(remainingMinor: 5000, amountMinor: 5001),
        throwsA(isA<CreditMathException>()),
      );
    });

    test('rejette un remboursement ≤ 0', () {
      expect(
        () => CreditMath.validateRepayment(remainingMinor: 5000, amountMinor: 0),
        throwsA(isA<CreditMathException>()),
      );
      expect(
        () => CreditMath.validateRepayment(remainingMinor: 5000, amountMinor: -100),
        throwsA(isA<CreditMathException>()),
      );
    });
  });

  group('CreditMath.applyRepayment', () {
    test('retourne le nouveau solde restant', () {
      final balance = CreditMath.applyRepayment(
        principalMinor: 10000,
        paidMinor: 2000,
        amountMinor: 3000,
      );
      expect(balance, 5000);
    });

    test('rejette un sur-paiement', () {
      expect(
        () => CreditMath.applyRepayment(
          principalMinor: 10000,
          paidMinor: 8000,
          amountMinor: 3000,
        ),
        throwsA(isA<CreditMathException>()),
      );
    });
  });
}
