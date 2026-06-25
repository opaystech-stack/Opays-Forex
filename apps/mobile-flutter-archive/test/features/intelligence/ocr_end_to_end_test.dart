import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/providers.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_controller.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_review_controller.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_ocr_service.dart';
import 'package:opaysbiz/features/intelligence/data/stock_feed_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';

/// Tests d'intégration **OCR mobile bout-en-bout** (tâche 11.2).
///
/// On exerce la chaîne d'alimentation du stock par OCR de bout en bout, **sans
/// appareil ni émulateur** (run-once `flutter test`), en réutilisant les vrais
/// composants de la couche intelligence et en n'injectant des doublures qu'aux
/// **frontières matérielles** :
/// - la caméra / sélection de fichier ([StockFeedFilePicker] factice renvoyant
///   des octets fixes) ;
/// - le transport réseau (`HttpClientAdapter` Dio factice sur le vrai
///   [IntelligenceApiClient]) renvoyant une réponse `POST /ai/ocr/invoice`
///   déterministe, ou simulant l'absence de réseau ;
/// - la `File_Sync` d'extractions différées ([OcrExtractionQueue] factice) ;
/// - le Stockage_Local (base Drift **en mémoire**).
///
/// Toute la logique métier réelle est traversée : [StockFeedController] (9.1) →
/// [IntelligenceOcrService] (7.1) → `OcrDraftMapper` (4.4) →
/// [StockFeedReviewController] (9.2) + `FuzzyMatcher` (4.2) →
/// [StockFeedRepository.validateAndCommit] (7.2) → Mouvement_Stock_IN local +
/// File_Sync.
///
/// Scénarios :
/// 1. **Chaîne nominale** : photo → brouillon → révision (fuzzy match accepté +
///    saisie du coût manquant) → validation → un Mouvement_Stock_IN par article
///    dans le Stockage_Local de la Boutique_Active + une entrée File_Sync par
///    mouvement (tenant/store/unitCostMinor corrects). _R10.1, R10.2, R10.3,
///    R11.5._
/// 2. **Hors ligne puis reprise** : extraction forcée hors réseau ⇒ mise en
///    File_Sync + message FR, **sans bloquer** l'écriture cœur du stock ; puis
///    retour réseau ⇒ l'extraction en attente est rejouée avec succès. _R7.5,
///    R10.4._

const String _tenantId = 'tenant-e2e';
const String _storeId = 'store-e2e';

/// Réponse `POST /ai/ocr/invoice` déterministe : deux Article_Extrait, dont le
/// second sans coût (pour exercer le blocage de validation R11.4 et l'édition).
const Map<String, dynamic> _ocrInvoiceResponse = <String, dynamic>{
  'currency': 'USD',
  'lines': <Map<String, dynamic>>[
    {'label': 'Robe Wax', 'quantity': 3, 'unitPriceMinor': 1200},
    {'label': 'Foulard', 'quantity': 5},
  ],
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Intégration OCR mobile bout-en-bout (tâche 11.2)', () {
    test(
        'photo → brouillon → révision → Mouvement_Stock_IN local + File_Sync '
        '(R10.1, R10.2, R10.3, R11.5)', () async {
      final db = AppDatabase(NativeDatabase.memory());
      final queue = _RecordingOcrQueue();
      final adapter = _SwitchableAdapter(body: _ocrInvoiceResponse);
      final client = _intelligenceClient(adapter);
      final container = _container(
        db: db,
        queue: queue,
        client: client,
        picker: _FakeFilePicker(),
      );
      addTearDown(() async {
        container.dispose();
        client.dio.close(force: true);
        await db.close();
      });

      // Catalogue de la Boutique_Active : un produit pour le Fuzzy_Match.
      await _seedProduct(db, id: 'prod-robe', name: 'Robe Wax');

      // --- 1) Caméra mockée + OCR mocké → feed(photo) construit le brouillon.
      container.listen<StockFeedState>(
        stockFeedControllerProvider,
        (_, __) {},
      );
      final feedController = container.read(stockFeedControllerProvider.notifier);
      await feedController.feed(StockFeedPickSource.photo);

      final feedState = container.read(stockFeedControllerProvider);
      expect(feedState.phase, StockFeedPhase.ready);
      expect(feedState.isReady, isTrue);
      expect(adapter.lastPath, HttpIntelligenceOcrService.endpoint);
      expect(queue.pending, isEmpty); // en ligne : rien de différé

      final draft = feedState.draft!;
      expect(draft.storeId, _storeId);
      expect(draft.items, hasLength(2));
      expect(draft.items[0].label, 'Robe Wax');
      expect(draft.items[0].quantity, 3);
      expect(draft.items[0].unitCost?.amountMinor, 1200);
      // Le second article n'a pas de coût extrait (bloque la validation R11.4).
      expect(draft.items[1].hasUnitCost, isFalse);

      // --- 2) Révision : fuzzy match accepté + saisie du coût manquant.
      container.listen<StockFeedReviewState>(
        stockFeedReviewControllerProvider(draft),
        (_, __) {},
      );
      // Attendre le chargement du Catalogue (lecture Drift asynchrone).
      await _pumpUntil(
        () => container
            .read(stockFeedReviewControllerProvider(draft))
            .catalogueLoaded,
      );
      final review =
          container.read(stockFeedReviewControllerProvider(draft).notifier);

      // Fuzzy_Match restreint au Catalogue de la Boutique_Active (R11.2).
      final candidates = review.candidatesFor(0);
      expect(candidates, isNotEmpty);
      expect(candidates.first.productId, 'prod-robe');
      review.acceptCandidate(0, candidates.first); // rattachement (R11.3)

      // Tant que le coût du 2e article manque, la validation est bloquée (R11.4).
      expect(
        container.read(stockFeedReviewControllerProvider(draft)).canValidate,
        isFalse,
      );
      review.setUnitCostMinor(1, 800, currency: Currency.usd);
      expect(
        container.read(stockFeedReviewControllerProvider(draft)).canValidate,
        isTrue,
      );

      // --- 3) Validation → Mouvement_Stock_IN local + File_Sync (R11.5).
      final committed = await review.commit();
      expect(committed, isTrue);

      final result =
          container.read(stockFeedReviewControllerProvider(draft)).result;
      expect(result, isNotNull);
      expect(result!.storeId, _storeId);
      expect(result.movements, hasLength(2));

      // Un Mouvement_Stock_IN par article dans le Stockage_Local.
      final movements = await (db.select(db.stockMovements)
            ..where((t) => t.reason.equals('stock-feed:mobile')))
          .get();
      expect(movements, hasLength(2));
      expect(movements.every((m) => m.type == 'IN'), isTrue);

      final robe = movements.firstWhere((m) => m.productId == 'prod-robe');
      expect(robe.quantity, 3);
      expect(robe.unitCostMinor, 1200);

      // Article non rattaché : productId = libellé (aucun Fuzzy_Match accepté).
      final foulard = movements.firstWhere((m) => m.productId == 'Foulard');
      expect(foulard.quantity, 5);
      expect(foulard.unitCostMinor, 800);

      // Une entrée File_Sync (PendingSync) par mouvement, scope + coût corrects.
      final pending = await db.select(db.pendingSync).get();
      expect(pending, hasLength(2));
      for (final entry in pending) {
        expect(entry.entity, 'stock_movement');
        expect(entry.payloadJson, contains('"tenantId":"$_tenantId"'));
        expect(entry.payloadJson, contains('"storeId":"$_storeId"'));
        expect(entry.payloadJson, contains('"type":"IN"'));
        expect(entry.payloadJson, contains('"currency":"USD"'));
      }
      final robePayload =
          pending.firstWhere((p) => p.payloadJson.contains('"productId":"prod-robe"'));
      expect(robePayload.payloadJson, contains('"unitCostMinor":1200'));
      final foulardPayload =
          pending.firstWhere((p) => p.payloadJson.contains('"productId":"Foulard"'));
      expect(foulardPayload.payloadJson, contains('"unitCostMinor":800'));
    });

    test(
        'hors ligne → extraction en File_Sync + message FR, cœur stock non '
        "bloqué ; retour réseau → reprise de l'extraction (R7.5, R10.4)",
        () async {
      final db = AppDatabase(NativeDatabase.memory());
      final queue = _RecordingOcrQueue();
      // Démarre hors réseau : toute requête lève une connectionError.
      final adapter = _SwitchableAdapter(body: _ocrInvoiceResponse, offline: true);
      final client = _intelligenceClient(adapter);
      final container = _container(
        db: db,
        queue: queue,
        client: client,
        picker: _FakeFilePicker(),
      );
      addTearDown(() async {
        container.dispose();
        client.dio.close(force: true);
        await db.close();
      });

      // --- 1) Extraction hors réseau → mise en File_Sync + message FR (R10.4).
      container.listen<StockFeedState>(stockFeedControllerProvider, (_, __) {});
      final feedController = container.read(stockFeedControllerProvider.notifier);
      await feedController.feed(StockFeedPickSource.photo);

      final offlineState = container.read(stockFeedControllerProvider);
      expect(offlineState.phase, StockFeedPhase.offlineQueued);
      expect(offlineState.draft, isNull);
      expect(offlineState.message, contains('réseau'));

      // La demande d'extraction est différée, fidèle à l'entrée.
      expect(queue.pending, hasLength(1));
      final queued = queue.pending.single;
      expect(queued.storeId, _storeId);
      expect(queued.filename, _FakeFilePicker.filename);
      expect(queued.bytes, _FakeFilePicker.bytes);

      // --- 2) Le cœur métier (écriture du stock) reste possible hors ligne.
      final coreDraft = BrouillonAlimentation(
        id: 'core-offline',
        storeId: _storeId,
        items: [
          ExtractedItem(
            label: 'Sel',
            quantity: 10,
            unitCost: Money.of(500, Currency.usd),
            matchedProductId: 'prod-sel',
          ),
        ],
      );
      final repository = container.read(stockFeedRepositoryProvider);
      final coreResult =
          await repository.validateAndCommit(coreDraft, tenantId: _tenantId);
      expect(coreResult.movements, hasLength(1));

      final coreRows = await (db.select(db.stockMovements)
            ..where((t) => t.productId.equals('prod-sel')))
          .get();
      expect(coreRows, hasLength(1));
      expect(coreRows.single.type, 'IN');
      expect(coreRows.single.quantity, 10);

      // --- 3) Retour réseau → l'extraction en attente est rejouée avec succès.
      adapter.offline = false;
      final resumedUpload = OcrFileUpload(
        bytes: queued.bytes,
        filename: queued.filename,
        contentType: queued.contentType,
      );
      final ocrService = container.read(intelligenceOcrServiceProvider);
      final resumed =
          await ocrService.extract(resumedUpload, storeId: queued.storeId);

      expect(resumed.status, OcrExtractionStatus.success);
      expect(resumed.isSuccess, isTrue);
      expect(resumed.draft, isNotNull);
      expect(resumed.draft!.storeId, _storeId);
      expect(resumed.draft!.items, hasLength(2));
      expect(adapter.lastPath, HttpIntelligenceOcrService.endpoint);
    });
  });
}

/// Construit un [ProviderContainer] câblé sur les doublures de frontière et le
/// Stockage_Local en mémoire ; tout le reste utilise les vrais providers.
ProviderContainer _container({
  required AppDatabase db,
  required OcrExtractionQueue queue,
  required IntelligenceApiClient client,
  required StockFeedFilePicker picker,
}) {
  return ProviderContainer(
    overrides: [
      appDatabaseProvider.overrideWithValue(db),
      currentTenantIdProvider.overrideWithValue(_tenantId),
      activeStoreIdProvider.overrideWithValue(_storeId),
      intelligenceApiClientProvider.overrideWithValue(client),
      intelligenceOcrExtractionQueueProvider.overrideWithValue(queue),
      stockFeedFilePickerProvider.overrideWithValue(picker),
    ],
  );
}

/// Vrai [IntelligenceApiClient] dont le transport Dio est l'adaptateur factice.
IntelligenceApiClient _intelligenceClient(HttpClientAdapter adapter) {
  final client = IntelligenceApiClient(
    baseUrl: 'http://localhost:3000',
    tokenStore: SecureTokenStore(storage: _InMemorySecureStorage()),
  );
  client.dio.httpClientAdapter = adapter;
  return client;
}

/// Insère un produit dans le Catalogue local de la Boutique_Active.
Future<void> _seedProduct(
  AppDatabase db, {
  required String id,
  required String name,
}) {
  return db.into(db.products).insert(
        ProductsCompanion.insert(
          id: id,
          sku: 'sku-$id',
          name: name,
          sellingPriceMinor: 2000,
          storeId: const Value(_storeId),
          updatedAt: DateTime.utc(2024),
        ),
      );
}

/// Boucle jusqu'à ce que [predicate] soit vrai (chargements async bornés).
Future<void> _pumpUntil(
  bool Function() predicate, {
  Duration step = const Duration(milliseconds: 5),
  int maxSteps = 200,
}) async {
  for (var i = 0; i < maxSteps && !predicate(); i++) {
    await Future<void>.delayed(step);
  }
}

/// Sélecteur de fichier/photo factice : renvoie toujours des octets fixes,
/// quelle que soit la [StockFeedPickSource] (caméra / PDF / Excel).
class _FakeFilePicker implements StockFeedFilePicker {
  static final Uint8List bytes =
      Uint8List.fromList(<int>[0x25, 0x50, 0x44, 0x46, 0x2D, 0x31]);
  static const String filename = 'facture.jpg';

  @override
  Future<OcrFileUpload?> pick(StockFeedPickSource source) async {
    return OcrFileUpload(
      bytes: bytes,
      filename: filename,
      contentType: 'image/jpeg',
    );
  }
}

/// `File_Sync` factice : conserve les demandes d'extraction différées (R10.4).
class _RecordingOcrQueue implements OcrExtractionQueue {
  final List<PendingOcrExtraction> pending = <PendingOcrExtraction>[];

  @override
  Future<void> enqueue(PendingOcrExtraction extraction) async {
    pending.add(extraction);
  }
}

/// Adaptateur HTTP commutable : simule l'absence de réseau ([offline] = true,
/// `connectionError`) ou renvoie un corps JSON fixe (en ligne). Mémorise le
/// chemin de la dernière requête pour vérifier le câblage `POST /ai/ocr/invoice`.
class _SwitchableAdapter implements HttpClientAdapter {
  _SwitchableAdapter({required this.body, this.offline = false});

  final Object? body;
  bool offline;
  String? lastPath;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastPath = options.path;
    if (offline) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.connectionError,
        error: 'offline (test)',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Stockage sécurisé **en mémoire** (fake) : aucun accès plateforme/réseau.
class _InMemorySecureStorage implements FlutterSecureStorage {
  final Map<String, String> _data = <String, String>{};

  @override
  dynamic noSuchMethod(Invocation invocation) {
    final name = invocation.memberName;
    if (name == #write) {
      final key = invocation.namedArguments[#key] as String;
      final value = invocation.namedArguments[#value] as String?;
      if (value == null) {
        _data.remove(key);
      } else {
        _data[key] = value;
      }
      return Future<void>.value();
    }
    if (name == #read) {
      final key = invocation.namedArguments[#key] as String;
      return Future<String?>.value(_data[key]);
    }
    if (name == #delete) {
      final key = invocation.namedArguments[#key] as String;
      _data.remove(key);
      return Future<void>.value();
    }
    return Future<void>.value();
  }
}
