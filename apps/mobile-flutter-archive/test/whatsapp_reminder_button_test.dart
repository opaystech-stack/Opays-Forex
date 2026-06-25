import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';
import 'package:opaysbiz/domain/entities/credit.dart';
import 'package:opaysbiz/domain/entities/credit_payment.dart';
import 'package:opaysbiz/domain/entities/customer.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/presentation/whatsapp_reminder_button.dart';

/// WhatsAppShareService de test : capture l'appel de relance et peut échouer.
class _SpyShareService implements WhatsAppShareService {
  String? reminderMessage;
  String? reminderPhone;
  bool shouldThrow = false;

  @override
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  }) async {
    if (shouldThrow) {
      throw const WhatsAppShareException('Impossible d’ouvrir WhatsApp.');
    }
    reminderPhone = recipientPhone;
    reminderMessage = message;
  }

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) async {}

  @override
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  }) async {}
}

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

Future<void> _pump(
  WidgetTester tester, {
  required Customer customer,
  required Credit credit,
  WhatsAppShareService? share,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        if (share != null)
          whatsAppShareServiceProvider.overrideWithValue(share),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: WhatsAppReminderButton(customer: customer, credit: credit),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('WhatsAppReminderButton (Requirement 16)', () {
    testWidgets('R16.1 — affiché lorsque le Credit est en retard (solde > 0)',
        (tester) async {
      await _pump(
        tester,
        customer: _customer(),
        credit: _credit(50000, [_payment(20000)]), // solde 30000 > 0
      );

      expect(find.byKey(const Key('whatsapp_reminder_button')), findsOneWidget);
      expect(find.text(WhatsAppReminderButton.label), findsOneWidget);
    });

    testWidgets('R16.1 — masqué lorsque le Credit est soldé (solde = 0)',
        (tester) async {
      await _pump(
        tester,
        customer: _customer(),
        credit: _credit(50000, [_payment(50000)]), // solde 0
      );

      expect(find.byKey(const Key('whatsapp_reminder')), findsNothing);
      expect(find.byKey(const Key('whatsapp_reminder_button')), findsNothing);
    });

    testWidgets(
        'R16.2/R16.3 — déclenche la relance vers le numéro avec nom + solde',
        (tester) async {
      final spy = _SpyShareService();
      await _pump(
        tester,
        customer: _customer(),
        credit: _credit(50000, [_payment(20000)]), // solde 30000 => 300.00 USD
        share: spy,
      );

      await tester.tap(find.byKey(const Key('whatsapp_reminder_button')));
      await tester.pumpAndSettle();

      expect(spy.reminderPhone, '+243990000000'); // R16.3
      expect(spy.reminderMessage, contains('Mwamba')); // R16.2
      expect(spy.reminderMessage, contains('300.00 USD')); // R16.2
    });

    testWidgets('R16.4 — désactivé et message français si pas de numéro',
        (tester) async {
      final spy = _SpyShareService();
      await _pump(
        tester,
        customer: _customer(whatsapp: null),
        credit: _credit(50000, [_payment(20000)]),
        share: spy,
      );

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('whatsapp_reminder_button')),
      );
      expect(button.onPressed, isNull); // désactivé
      expect(
        find.byKey(const Key('whatsapp_reminder_missing_number')),
        findsOneWidget,
      );
      expect(
        find.text(WhatsAppReminderButton.missingWhatsAppMessage),
        findsOneWidget,
      );

      // Aucun partage déclenché.
      expect(spy.reminderPhone, isNull);
    });

    testWidgets('R16.3 — un échec de partage affiche un message français',
        (tester) async {
      final spy = _SpyShareService()..shouldThrow = true;
      await _pump(
        tester,
        customer: _customer(),
        credit: _credit(50000, [_payment(20000)]),
        share: spy,
      );

      await tester.tap(find.byKey(const Key('whatsapp_reminder_button')));
      await tester.pump(); // déclenche le SnackBar

      expect(find.text('Impossible d’ouvrir WhatsApp.'), findsOneWidget);
    });
  });
}
