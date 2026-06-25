import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';
import 'package:opaysbiz/features/invoices/data/invoice_repository.dart';
import 'package:opaysbiz/features/invoices/presentation/invoice_view.dart';

/// InvoiceRepository de test : renvoie un résultat prédéfini sans réseau.
class _FakeInvoiceRepository implements InvoiceRepository {
  _FakeInvoiceRepository(this._result);

  final InvoicePdfResult _result;

  @override
  Future<InvoicePdfResult> pdf(String saleId) async => _result;

  @override
  List<String> get pendingRequests => const [];

  @override
  Future<List<InvoicePdf>> processPending({
    void Function(InvoicePdf invoice)? onReady,
  }) async =>
      const [];
}

/// WhatsAppShareService de test : capture l'appel et peut simuler un échec.
class _SpyShareService implements WhatsAppShareService {
  String? sharedMessage;
  String? sharedPhone;
  bool shouldThrow = false;

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) async {
    if (shouldThrow) {
      throw const WhatsAppShareException('Impossible d’ouvrir WhatsApp.');
    }
    sharedMessage = message;
    sharedPhone = recipientPhone;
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

Future<void> _pump(
  WidgetTester tester, {
  required InvoicePdfResult result,
  WhatsAppShareService? share,
  Uri? invoiceLink,
  String? recipientPhone,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        invoiceRepositoryProvider
            .overrideWithValue(_FakeInvoiceRepository(result)),
        if (share != null)
          whatsAppShareServiceProvider.overrideWithValue(share),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        home: InvoiceView(
          saleId: 'sale-1',
          invoiceLink: invoiceLink,
          recipientPhone: recipientPhone,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('InvoiceView (Requirement 11)', () {
    testWidgets('R11.2/R11.3 — affiche la facture, le QR et le bouton partager',
        (tester) async {
      await _pump(
        tester,
        result: InvoicePdfReady(
          InvoicePdf(saleId: 'sale-1', bytes: Uint8List.fromList([1, 2, 3])),
        ),
      );

      expect(find.byKey(const Key('invoice_pdf_preview')), findsOneWidget);
      expect(find.byKey(const Key('invoice_qr_note')), findsOneWidget);
      expect(find.byKey(const Key('invoice_share_whatsapp')), findsOneWidget);
    });

    testWidgets('R11.4 — le bouton déclenche le Partage_WhatsApp',
        (tester) async {
      final spy = _SpyShareService();
      await _pump(
        tester,
        result: InvoicePdfReady(
          InvoicePdf(saleId: 'sale-1', bytes: Uint8List.fromList([1, 2, 3])),
        ),
        share: spy,
        invoiceLink: Uri.parse('https://opays.io/f/sale-1'),
        recipientPhone: '+243812345678',
      );

      await tester.tap(find.byKey(const Key('invoice_share_whatsapp')));
      await tester.pumpAndSettle();

      expect(spy.sharedMessage, contains('https://opays.io/f/sale-1'));
      expect(spy.sharedPhone, '+243812345678');
    });

    testWidgets('R11.4 — un échec de partage affiche un message français',
        (tester) async {
      final spy = _SpyShareService()..shouldThrow = true;
      await _pump(
        tester,
        result: InvoicePdfReady(
          InvoicePdf(saleId: 'sale-1', bytes: Uint8List.fromList([1, 2, 3])),
        ),
        share: spy,
      );

      await tester.tap(find.byKey(const Key('invoice_share_whatsapp')));
      await tester.pump(); // déclenche le SnackBar

      expect(find.text('Impossible d’ouvrir WhatsApp.'), findsOneWidget);
    });

    testWidgets(
        'R11.5 — hors réseau, message français non bloquant (pas d’erreur)',
        (tester) async {
      await _pump(
        tester,
        result: const InvoicePdfQueued(
          saleId: 'sale-1',
          message: InvoiceRepository.offlineMessage,
        ),
      );

      expect(find.byKey(const Key('invoice_queued_message')), findsOneWidget);
      expect(find.text(InvoiceRepository.offlineMessage), findsOneWidget);
      // Aucun bouton de partage tant que la facture n'est pas disponible,
      // et aucune carte d'erreur bloquante.
      expect(find.byKey(const Key('invoice_share_whatsapp')), findsNothing);
      expect(find.byKey(const Key('invoice_error')), findsNothing);
    });
  });
}
