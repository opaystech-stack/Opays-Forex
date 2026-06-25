import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_controller.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_ocr_service.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';
import 'package:opaysbiz/features/intelligence/presentation/stock_feed_screen.dart';

/// Widget tests — Écran d'alimentation du stock par OCR (`StockFeedScreen`) et
/// `StockFeedController` (tâche 9.1).
///
/// Couvre, **sans aucun plugin réel** (sélecteur de fichier et `OcrService`
/// remplacés par des fakes purs injectés via `ProviderScope`) :
/// - R10.1 : boutons photo / import PDF / import Excel visibles ;
/// - R10.2/R10.3 : succès → brouillon exposé + navigation vers la révision ;
/// - R10.4 : hors réseau → message français ;
/// - R10.5 : extraction vide → message français.

/// Faux `OcrService` : retourne un [OcrExtractionResult] configurable et
/// mémorise le fichier reçu. Aucune dépendance réseau.
class _FakeOcrService implements IntelligenceOcrService {
  _FakeOcrService(this._build);

  final OcrExtractionResult Function(String storeId) _build;
  OcrFileUpload? lastFile;
  String? lastStoreId;

  @override
  Future<OcrExtractionResult> extract(
    OcrFileUpload file, {
    required String storeId,
  }) async {
    lastFile = file;
    lastStoreId = storeId;
    return _build(storeId);
  }
}

/// Faux sélecteur de fichier : fournit des octets simulés (jamais de plugin).
class _FakePicker implements StockFeedFilePicker {
  _FakePicker({this.upload});

  final OcrFileUpload? upload;
  StockFeedPickSource? lastSource;

  @override
  Future<OcrFileUpload?> pick(StockFeedPickSource source) async {
    lastSource = source;
    return upload;
  }
}

OcrFileUpload _fakeUpload() => OcrFileUpload(
      bytes: Uint8List.fromList(const [1, 2, 3, 4]),
      filename: 'facture.jpg',
      contentType: 'image/jpeg',
    );

BrouillonAlimentation _draftWithItems(String storeId) => BrouillonAlimentation(
      id: 'draft-1',
      storeId: storeId,
      items: [
        ExtractedItem(
          label: 'Riz 25kg',
          quantity: 3,
          unitCost: Money.of(1500, Currency.usd),
        ),
      ],
    );

Future<void> _pumpScreen(
  WidgetTester tester, {
  required IntelligenceOcrService ocrService,
  required StockFeedFilePicker picker,
  String activeStoreId = 'store-1',
  void Function(BuildContext, BrouillonAlimentation)? onOpenReview,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        intelligenceOcrServiceProvider.overrideWithValue(ocrService),
        stockFeedFilePickerProvider.overrideWithValue(picker),
        activeStoreIdProvider.overrideWithValue(activeStoreId),
      ],
      child: MaterialApp(
        home: StockFeedScreen(onOpenReview: onOpenReview),
      ),
    ),
  );
  await tester.pump();
}

void main() {
  group('StockFeedScreen — composition (R10.1, R17.1, R17.2)', () {
    testWidgets('affiche les boutons photo / PDF / Excel', (tester) async {
      await _pumpScreen(
        tester,
        ocrService: _FakeOcrService((_) => const OcrExtractionResult.empty()),
        picker: _FakePicker(upload: _fakeUpload()),
      );

      expect(find.byKey(const Key('stock_feed_photo_button')), findsOneWidget);
      expect(find.byKey(const Key('stock_feed_pdf_button')), findsOneWidget);
      expect(find.byKey(const Key('stock_feed_excel_button')), findsOneWidget);
    });

    testWidgets('les boutons exposent une cible tactile ≥ 48 dp (R17.2)',
        (tester) async {
      await _pumpScreen(
        tester,
        ocrService: _FakeOcrService((_) => const OcrExtractionResult.empty()),
        picker: _FakePicker(upload: _fakeUpload()),
      );

      for (final key in const [
        Key('stock_feed_photo_button'),
        Key('stock_feed_pdf_button'),
        Key('stock_feed_excel_button'),
      ]) {
        final size = tester.getSize(find.byKey(key));
        expect(
          size.height,
          greaterThanOrEqualTo(48.0),
          reason: 'cible tactile < 48 dp pour $key',
        );
      }
    });
  });

  group('StockFeedScreen — succès (R10.2, R10.3)', () {
    testWidgets('extraction réussie → brouillon exposé et navigation révision',
        (tester) async {
      BrouillonAlimentation? captured;
      final ocr = _FakeOcrService(
        (storeId) => OcrExtractionResult.success(_draftWithItems(storeId)),
      );
      final picker = _FakePicker(upload: _fakeUpload());

      await _pumpScreen(
        tester,
        ocrService: ocr,
        picker: picker,
        onOpenReview: (_, draft) => captured = draft,
      );

      await tester.tap(find.byKey(const Key('stock_feed_photo_button')));
      await tester.pumpAndSettle();

      // La photo a bien été transmise à l'OCR pour la Boutique_Active.
      expect(picker.lastSource, StockFeedPickSource.photo);
      expect(ocr.lastStoreId, 'store-1');
      expect(ocr.lastFile, isNotNull);

      // Le brouillon construit est exposé à la couche présentation (navigation).
      expect(captured, isNotNull);
      expect(captured!.storeId, 'store-1');
      expect(captured!.items, hasLength(1));
      expect(captured!.items.first.label, 'Riz 25kg');

      // Aucun message d'erreur affiché en cas de succès.
      expect(find.byKey(const Key('stock_feed_message')), findsNothing);
    });
  });

  group('StockFeedScreen — issues non bloquantes (R10.4, R10.5)', () {
    testWidgets('hors réseau → message français (R10.4)', (tester) async {
      await _pumpScreen(
        tester,
        ocrService:
            _FakeOcrService((_) => const OcrExtractionResult.offlineQueued()),
        picker: _FakePicker(upload: _fakeUpload()),
      );

      await tester.tap(find.byKey(const Key('stock_feed_pdf_button')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('stock_feed_message')), findsOneWidget);
      expect(find.textContaining('réseau'), findsOneWidget);
      // Offline-first : jamais de « connexion requise ».
      expect(find.textContaining('connexion requise'), findsNothing);
    });

    testWidgets('extraction vide → message français (R10.5)', (tester) async {
      await _pumpScreen(
        tester,
        ocrService: _FakeOcrService((_) => const OcrExtractionResult.empty()),
        picker: _FakePicker(upload: _fakeUpload()),
      );

      await tester.tap(find.byKey(const Key('stock_feed_excel_button')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('stock_feed_message')), findsOneWidget);
      expect(find.textContaining('manuellement'), findsOneWidget);
    });

    testWidgets("sélection annulée → aucun message, retour à l'état initial",
        (tester) async {
      await _pumpScreen(
        tester,
        ocrService: _FakeOcrService((_) => const OcrExtractionResult.empty()),
        picker: _FakePicker(),
      );

      await tester.tap(find.byKey(const Key('stock_feed_photo_button')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('stock_feed_message')), findsNothing);
      expect(find.byKey(const Key('stock_feed_working')), findsNothing);
    });
  });
}
