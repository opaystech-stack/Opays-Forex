import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/cold_start/application/cold_start_controller.dart';
import 'package:opaysbiz/features/cold_start/application/cold_start_state.dart';
import 'package:opaysbiz/features/cold_start/data/catalog_repository.dart';
import 'package:opaysbiz/features/cold_start/data/ocr_service.dart';

/// Tests d'exemple du `ColdStartController` (couche `application`).
///
/// Vérifie le câblage du parcours d'amorçage du stock « cold start » en isolant
/// totalement le contrôleur du réseau et du Stockage_Local :
///  - `OcrService` est remplacé par un faux scénarisable (succès / vide / hors
///    réseau), sans aucun appel HTTP ;
///  - `CatalogRepository` est remplacé par un faux mémoire (aucune base Drift),
///    pour vérifier la délégation à la confirmation.
///
/// Couvre :
///  - R5.4 : hors réseau, la demande d'extraction est mise en attente et un
///    message français non bloquant est affiché ;
///  - R5.5 : au retour du réseau, le rejeu notifie que la liste est prête ;
///  - R4.5 : une extraction vide affiche un message français invitant à
///    réessayer ou à saisir manuellement.

/// Faux Service_OCR scénarisable : restitue un résultat prédéfini, simule une
/// extraction vide, ou lève une `OcrException` (réseau ou traitement) — sans
/// aucun appel HTTP. Mémorise le dernier upload reçu et le nombre d'appels.
class FakeOcrService implements OcrService {
  FakeOcrService();

  /// Résultat à renvoyer au prochain appel (ignoré si [exception] est défini).
  OcrInvoiceResult result = const OcrInvoiceResult(currency: 'USD', lines: []);

  /// Exception à lever au prochain appel (prioritaire sur [result]).
  OcrException? exception;

  int fileCalls = 0;
  int photoCalls = 0;
  OcrUpload? lastUpload;

  @override
  Future<OcrInvoiceResult> extractFromFile(OcrUpload file) async {
    fileCalls++;
    lastUpload = file;
    final e = exception;
    if (e != null) throw e;
    return result;
  }

  @override
  Future<OcrInvoiceResult> extractFromPhoto(OcrUpload image) async {
    photoCalls++;
    lastUpload = image;
    final e = exception;
    if (e != null) throw e;
    return result;
  }
}

/// Faux Catalogue mémoire : enregistre les produits confirmés sans toucher au
/// Stockage_Local ni à la File_Sync. `implements` (et non `extends`) afin de
/// ne dépendre ni d'`AppDatabase` ni de `LocalWrite`.
class FakeCatalogRepository implements CatalogRepository {
  final List<ReviewedProduct> confirmed = <ReviewedProduct>[];
  String? lastStoreId;
  int confirmCalls = 0;

  @override
  Future<List<String>> confirmProducts(
    List<ReviewedProduct> products, {
    required String storeId,
  }) async {
    confirmCalls++;
    lastStoreId = storeId;
    confirmed
      ..clear()
      ..addAll(products);
    return List<String>.generate(products.length, (i) => 'cat-id-$i');
  }
}

OcrUpload _upload([String name = 'facture.pdf']) =>
    OcrUpload(bytes: Uint8List.fromList(const [1, 2, 3]), filename: name);

OcrInvoiceResult _resultWith(List<OcrInvoiceLine> lines, {String currency = 'USD'}) =>
    OcrInvoiceResult(currency: currency, lines: lines);

const _line = OcrInvoiceLine(
  label: 'Tissu wax',
  quantity: 10,
  unitPriceMinor: 1500,
  lineTotalMinor: 15000,
);

void main() {
  late FakeOcrService ocr;
  late FakeCatalogRepository catalog;
  late ColdStartController controller;

  const storeId = 'store-1';

  ColdStartController build() => ColdStartController(
        ocr: ocr,
        catalog: catalog,
        activeStoreId: () => storeId,
      );

  setUp(() {
    ocr = FakeOcrService();
    catalog = FakeCatalogRepository();
    controller = build();
  });

  group('Hors réseau — mise en attente + message français (R5.4)', () {
    test('importFile hors réseau enfile la demande et informe sans bloquer',
        () async {
      ocr.exception = const OcrException(
        "Pas de connexion : l'extraction sera effectuée dès le retour du réseau.",
        isOffline: true,
      );

      await controller.importFile(_upload());

      final state = controller.state;
      // Branche offline : aucune erreur bloquante.
      expect(state.phase, ColdStartPhase.queuedOffline);
      expect(state.pendingExtraction, isTrue);
      // Message français non bloquant.
      expect(state.message, isNotNull);
      expect(state.message, contains('connexion'));
      expect(state.message, contains('réseau'));
      // Rien n'a été confirmé au Catalogue (offline-first, pas de réseau).
      expect(catalog.confirmCalls, 0);
      // La demande reste rejouable.
      expect(ocr.fileCalls, 1);
    });

    test('importPhoto hors réseau met aussi la demande en attente', () async {
      ocr.exception = const OcrException('peu importe', isOffline: true);

      await controller.importPhoto(_upload('photo.jpg'));

      expect(controller.state.phase, ColdStartPhase.queuedOffline);
      expect(controller.state.pendingExtraction, isTrue);
      expect(ocr.photoCalls, 1);
    });
  });

  group('Retour réseau — notification liste prête (R5.5)', () {
    test('retryPendingExtraction rejoue la source et notifie la liste prête',
        () async {
      // 1) Hors réseau : la demande (fichier) est mise en attente.
      ocr.exception = const OcrException('offline', isOffline: true);
      await controller.importFile(_upload());
      expect(controller.state.phase, ColdStartPhase.queuedOffline);

      // 2) Le réseau revient : l'extraction aboutit désormais.
      ocr
        ..exception = null
        ..result = _resultWith(const [_line], currency: 'CDF');
      await controller.retryPendingExtraction();

      final state = controller.state;
      expect(state.phase, ColdStartPhase.review);
      // R5.5 : notification « liste prête à être révisée ».
      expect(state.notifyReady, isTrue);
      expect(state.reviewedProducts, hasLength(1));
      expect(state.reviewedProducts.single.name, 'Tissu wax');
      expect(state.currency, 'CDF');
      // La source mise en attente (fichier) a bien été rejouée.
      expect(ocr.fileCalls, 2);
      expect(ocr.photoCalls, 0);
    });

    test('acknowledgeReady éteint la notification après affichage', () async {
      ocr.exception = const OcrException('offline', isOffline: true);
      await controller.importFile(_upload());
      ocr
        ..exception = null
        ..result = _resultWith(const [_line]);
      await controller.retryPendingExtraction();
      expect(controller.state.notifyReady, isTrue);

      controller.acknowledgeReady();
      expect(controller.state.notifyReady, isFalse);
    });

    test('retryPendingExtraction sans demande en attente est un no-op',
        () async {
      await controller.retryPendingExtraction();

      expect(controller.state.phase, ColdStartPhase.choosingSource);
      expect(ocr.fileCalls, 0);
      expect(ocr.photoCalls, 0);
    });
  });

  group('Extraction vide — message français (R4.5)', () {
    test("importFile avec résultat vide affiche le message d'extraction vide",
        () async {
      ocr.result = _resultWith(const []);

      await controller.importFile(_upload());

      final state = controller.state;
      expect(state.phase, ColdStartPhase.empty);
      expect(state.reviewedProducts, isEmpty);
      expect(state.message, isNotNull);
      // Message français invitant à réessayer ou saisir manuellement.
      expect(state.message, contains('Aucun produit'));
      expect(state.message, contains('manuellement'));
      // Aucune confirmation Catalogue sur une extraction vide.
      expect(catalog.confirmCalls, 0);
    });
  });

  group('Câblage nominal — extraction puis confirmation', () {
    test('importFile peuplant la révision puis confirm() délègue au Catalogue',
        () async {
      ocr.result = _resultWith(const [_line, _line]);

      await controller.importFile(_upload());
      expect(controller.state.phase, ColdStartPhase.review);
      expect(controller.state.canConfirm, isTrue);

      final ids = await controller.confirm();

      // La confirmation est déléguée au CatalogRepository (R4.4) avec la
      // Boutique_Active courante.
      expect(catalog.confirmCalls, 1);
      expect(catalog.lastStoreId, storeId);
      expect(catalog.confirmed, hasLength(2));
      expect(ids, hasLength(2));
      expect(controller.state.phase, ColdStartPhase.confirmed);
      expect(controller.state.confirmedIds, ids);
    });
  });
}
