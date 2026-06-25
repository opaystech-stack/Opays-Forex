import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/entities/credit.dart';
import 'package:opaysbiz/domain/entities/credit_payment.dart';
import 'package:opaysbiz/domain/entities/customer.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/domain/reminder_message_builder.dart';

Customer _customer({String name = 'Mwamba', String? whatsapp = '+243990000000'}) {
  return Customer(id: 'cust1', name: name, storeId: 'store1', whatsapp: whatsapp);
}

CreditPayment _payment(int amountMinor) {
  return CreditPayment(
    id: 'pay-$amountMinor',
    creditId: 'c1',
    amountMinor: amountMinor,
    currency: Currency.usd,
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
  group('ReminderMessageBuilder.build (R16.2)', () {
    test('inclut le nom du Client et le solde restant formaté', () {
      final credit = _credit(50000, [_payment(20000)]); // solde 30000 => 300.00 USD
      final message = ReminderMessageBuilder.build(
        customer: _customer(),
        credit: credit,
      );

      expect(message, contains('Mwamba'));
      expect(message, contains('300.00 USD'));
    });

    test('message en français, ton courtois', () {
      final message = ReminderMessageBuilder.build(
        customer: _customer(),
        credit: _credit(10000, const []),
      );

      expect(message, startsWith('Bonjour Mwamba,'));
      expect(message, contains('solde restant'));
      expect(message, contains('Merci pour votre confiance.'));
    });

    test('est déterministe (mêmes entrées => même message)', () {
      final customer = _customer();
      final credit = _credit(10000, const []);
      expect(
        ReminderMessageBuilder.build(customer: customer, credit: credit),
        ReminderMessageBuilder.build(customer: customer, credit: credit),
      );
    });

    test('respecte les devises sans centime (XOF)', () {
      final message = ReminderMessageBuilder.buildFromBalance(
        customerName: 'Kasongo',
        balanceMinor: 1500,
        currency: Currency.xof,
      );

      expect(message, contains('Kasongo'));
      expect(message, contains('1500 XOF'));
    });

    test('reste courtois sans nom (nom vide)', () {
      final message = ReminderMessageBuilder.buildFromBalance(
        customerName: '   ',
        balanceMinor: 5000,
        currency: Currency.usd,
      );

      expect(message, startsWith('Bonjour,'));
      expect(message, contains('50.00 USD'));
    });
  });
}
