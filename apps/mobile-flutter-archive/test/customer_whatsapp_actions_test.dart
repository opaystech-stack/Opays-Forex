import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';
import 'package:opaysbiz/domain/entities/customer.dart';
import 'package:opaysbiz/features/customers/presentation/customer_whatsapp_actions.dart';

/// WhatsAppShareService de test : capture le partage et peut échouer.
class _SpyShareService implements WhatsAppShareService {
  String? invoiceMessage;
  String? invoicePhone;
  bool shouldThrow = false;

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) async {
    if (shouldThrow) {
      throw const WhatsAppShareException('Impossible d’ouvrir WhatsApp.');
    }
    invoiceMessage = message;
    invoicePhone = recipientPhone;
  }

  @override
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  }) async {}

  @override
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  }) async {}
}

Customer _customer({String name = 'Mwamba', String? whatsapp = '+243990000000'}) {
  return Customer(id: 'cust1', name: name, storeId: 'store1', whatsapp: whatsapp);
}

Future<void> _pump(
  WidgetTester tester, {
  required Customer customer,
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
          body: CustomerWhatsAppShareButton(
            customer: customer,
            onShare: (service) => service.shareInvoice(
              message: 'Bonjour ${customer.name}',
              recipientPhone: customer.whatsapp,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('CustomerWhatsAppShareButton (Requirement 13.4)', () {
    testWidgets('R13.4 — activé et déclenche le partage si numéro présent',
        (tester) async {
      final spy = _SpyShareService();
      await _pump(tester, customer: _customer(), share: spy);

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('customer_whatsapp_share_button')),
      );
      expect(button.onPressed, isNotNull); // activé

      await tester.tap(find.byKey(const Key('customer_whatsapp_share_button')));
      await tester.pumpAndSettle();

      expect(spy.invoicePhone, '+243990000000');
      expect(spy.invoiceMessage, contains('Mwamba'));
      // Aucun message « numéro requis » lorsque le numéro est présent.
      expect(
        find.byKey(const Key('customer_whatsapp_missing_number')),
        findsNothing,
      );
    });

    testWidgets('R13.4 — désactivé et message français si pas de numéro',
        (tester) async {
      final spy = _SpyShareService();
      await _pump(tester, customer: _customer(whatsapp: null), share: spy);

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('customer_whatsapp_share_button')),
      );
      expect(button.onPressed, isNull); // désactivé : fiche conservée, action off
      expect(
        find.byKey(const Key('customer_whatsapp_missing_number')),
        findsOneWidget,
      );
      expect(
        find.text(CustomerWhatsAppShareButton.missingWhatsAppMessage),
        findsOneWidget,
      );

      // Aucun partage déclenché.
      expect(spy.invoicePhone, isNull);
      expect(spy.invoiceMessage, isNull);
    });

    testWidgets('R13.4 — numéro vide (espaces) traité comme absent',
        (tester) async {
      await _pump(tester, customer: _customer(whatsapp: '   '));

      final button = tester.widget<FilledButton>(
        find.byKey(const Key('customer_whatsapp_share_button')),
      );
      expect(button.onPressed, isNull);
      expect(
        find.byKey(const Key('customer_whatsapp_missing_number')),
        findsOneWidget,
      );
    });

    testWidgets('R13.4 — un échec de partage affiche un message français',
        (tester) async {
      final spy = _SpyShareService()..shouldThrow = true;
      await _pump(tester, customer: _customer(), share: spy);

      await tester.tap(find.byKey(const Key('customer_whatsapp_share_button')));
      await tester.pump(); // déclenche le SnackBar

      expect(find.text('Impossible d’ouvrir WhatsApp.'), findsOneWidget);
    });
  });
}
