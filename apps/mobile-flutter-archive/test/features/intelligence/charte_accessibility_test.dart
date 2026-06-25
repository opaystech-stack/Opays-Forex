import 'dart:typed_data';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/providers.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_controller.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_review_controller.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_ocr_service.dart';
import 'package:opaysbiz/features/intelligence/data/rag_repository.dart';
import 'package:opaysbiz/features/intelligence/data/stock_feed_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';
import 'package:opaysbiz/features/intelligence/presentation/onboarding_questionnaire_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/rag_query_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/stock_feed_review_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/stock_feed_screen.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Widget tests **transversaux** de charte graphique et d'accessibilité de la
/// couche intelligence (tâche 9.6). Contrairement aux tests par écran (9.1–9.5),
/// ils vérifient de manière **uniforme**, sur l'ensemble des écrans
/// d'intelligence, les invariants de la Requirement 17 :
///
/// - **R17.1** : application de la palette [VoiceFirstColors] (teal foncé
///   `#0F2A36`, accent teal `#2A9D8F`) — fond de Scaffold + ColorScheme ;
/// - **R17.2** : chaque élément interactif principal expose une Cible_Tactile
///   d'au moins 48 dp ([VoiceFirstDimensions.minTouchTargetDp]) ;
/// - **R17.3** : le Bouton_Micro des écrans de requête IA expose une
///   Cible_Tactile d'au moins 96 dp ([VoiceFirstDimensions.micButtonDp]) ;
/// - **R17.5** : les libellés, invites et messages sont en français.
///
/// Aucun plugin/réseau réel : `OcrService`, sélecteur de fichier, `RagRepository`
/// (STT/TTS) et stockage sécurisé sont remplacés par des fakes purs injectés via
/// `ProviderScope` ; le Stockage_Local utilise une base Drift **en mémoire**.

// ---------------------------------------------------------------------------
// Fakes partagés (aucune dépendance plateforme/réseau)
// ---------------------------------------------------------------------------

/// Faux `OcrService` : retourne un résultat fixe sans appel réseau.
class _FakeOcrService implements IntelligenceOcrService {
  @override
  Future<OcrExtractionResult> extract(
    OcrFileUpload file, {
    required String storeId,
  }) async =>
      const OcrExtractionResult.empty();
}

/// Faux sélecteur de fichier : ne sollicite jamais de plugin.
class _FakePicker implements StockFeedFilePicker {
  @override
  Future<OcrFileUpload?> pick(StockFeedPickSource source) async => OcrFileUpload(
        bytes: Uint8List.fromList(const [1, 2, 3, 4]),
        filename: 'facture.jpg',
        contentType: 'image/jpeg',
      );
}

/// Repository de révision enregistrant les validations (sans I/O réelle).
class _RecordingStockFeedRepository extends StockFeedRepository {
  _RecordingStockFeedRepository(super.db, super.localWrite);

  @override
  Future<StockFeedCommitResult> validateAndCommit(
    BrouillonAlimentation draft, {
    required String tenantId,
  }) async =>
      StockFeedCommitResult(
        storeId: draft.storeId,
        movements: const [],
        updatedQuantities: const {},
      );
}

/// Source de Catalogue factice : aucun produit (suffit pour la charte/UI).
class _EmptyCatalogueSource implements ReviewCatalogueSource {
  @override
  Future<List<Product>> productsForStore(String storeId) async =>
      const <Product>[];
}

/// Fake [RagRepository] : court-circuite tout réseau/vocal réel.
class _FakeRagRepository extends RagRepository {
  _FakeRagRepository()
      : super(
          apiClient: IntelligenceApiClient(
            baseUrl: 'http://localhost:3000',
            tokenStore: SecureTokenStore(storage: _InMemorySecureStorage()),
          ),
          ttsProvider: _NoopTts(),
          sttProvider: _NoopStt(),
        );

  @override
  Future<String?> captureSpokenQuestion({
    String localeId = kDefaultSttLocaleId,
  }) async =>
      null;

  @override
  Future<ReponseIa> askDocument(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) async =>
      const ReponseIa(answer: 'Réponse de test.');

  @override
  Future<ReponseIa> askData(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) async =>
      const ReponseIa(answer: 'Réponse de test.');
}

class _NoopTts implements TtsProvider {
  @override
  Future<bool> isAvailable() async => false;
  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}
  @override
  Future<void> stop() async {}
}

class _NoopStt implements SttProvider {
  @override
  Future<bool> isAvailable() async => false;
  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) async* {}
  @override
  Future<void> stop() async {}
}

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
    return Future<void>.value();
  }
}

// ---------------------------------------------------------------------------
// Helpers de montage
// ---------------------------------------------------------------------------

BrouillonAlimentation _reviewDraft() => BrouillonAlimentation(
      id: 'draft-1',
      storeId: 'store-1',
      items: [
        ExtractedItem(
          label: 'Riz 25kg',
          quantity: 3,
          unitCost: Money.of(1500, Currency.usd),
        ),
      ],
    );

/// Agrandit la surface pour que les `ListView` paresseux rendent tous leurs
/// enfants (boutons en bas d'écran).
Future<void> _useTallSurface(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1000, 2400));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

Future<void> _pumpStockFeed(WidgetTester tester) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        intelligenceOcrServiceProvider.overrideWithValue(_FakeOcrService()),
        stockFeedFilePickerProvider.overrideWithValue(_FakePicker()),
        activeStoreIdProvider.overrideWithValue('store-1'),
      ],
      child: const MaterialApp(home: StockFeedScreen()),
    ),
  );
  await tester.pump();
}

Future<void> _pumpReview(WidgetTester tester) async {
  final db = AppDatabase(NativeDatabase.memory());
  addTearDown(db.close);
  final repo = _RecordingStockFeedRepository(db, LocalWrite(db));
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        stockFeedRepositoryProvider.overrideWithValue(repo),
        reviewCatalogueSourceProvider.overrideWithValue(_EmptyCatalogueSource()),
        stockFeedAttributionProvider.overrideWithValue(
          (tenantId: 'tenant-1', storeId: 'store-1'),
        ),
      ],
      child: MaterialApp(home: StockFeedReviewScreen(draft: _reviewDraft())),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _pumpOnboarding(WidgetTester tester) async {
  await _useTallSurface(tester);
  final db = AppDatabase(NativeDatabase.memory());
  addTearDown(db.close);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        appDatabaseProvider.overrideWithValue(db),
        activeStoreIdProvider.overrideWithValue('store-1'),
      ],
      child: const MaterialApp(home: OnboardingQuestionnaireScreen()),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _pumpRagQuery(WidgetTester tester) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        ragRepositoryProvider.overrideWithValue(_FakeRagRepository()),
      ],
      child: MaterialApp(
        theme: VoiceFirstTheme.light,
        home: const RagQueryScreen(),
      ),
    ),
  );
  await tester.pump();
}

/// Lit le [ThemeData] résolu au plus près du premier `Scaffold` rendu.
ThemeData _scaffoldTheme(WidgetTester tester) =>
    Theme.of(tester.element(find.byType(Scaffold).first));

/// Vérifie que la palette teal [VoiceFirstColors] est appliquée (R17.1).
void _expectVoiceFirstPalette(WidgetTester tester) {
  // Un AppBar est présent (en-tête teal cohérent sur tous les écrans).
  expect(find.byType(AppBar), findsOneWidget);

  final theme = _scaffoldTheme(tester);
  expect(theme.scaffoldBackgroundColor, DesignTokens.voicePrimary);
  expect(theme.colorScheme.primary, DesignTokens.voicePrimary);
  expect(theme.colorScheme.secondary, DesignTokens.voiceAccent);
}

/// Vérifie que la cible identifiée par [key] mesure au moins 48 dp de haut.
void _expectMinTouchTarget(WidgetTester tester, Key key) {
  final size = tester.getSize(find.byKey(key));
  expect(
    size.height,
    greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
    reason: 'Cible tactile < 48 dp pour $key',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('R17.1 — palette VoiceFirstColors appliquée aux écrans intelligence',
      () {
    testWidgets("écran d'alimentation du stock (OCR)", (tester) async {
      await _pumpStockFeed(tester);
      _expectVoiceFirstPalette(tester);
    });

    testWidgets('écran de révision OCR', (tester) async {
      await _pumpReview(tester);
      _expectVoiceFirstPalette(tester);
    });

    testWidgets('écran de requête IA', (tester) async {
      await _pumpRagQuery(tester);
      _expectVoiceFirstPalette(tester);
    });

    testWidgets("écran d'onboarding questionnaire", (tester) async {
      await _pumpOnboarding(tester);
      _expectVoiceFirstPalette(tester);
    });
  });

  group('R17.2 — cibles tactiles principales ≥ 48 dp', () {
    testWidgets('boutons photo / PDF / Excel (alimentation du stock)',
        (tester) async {
      await _pumpStockFeed(tester);
      _expectMinTouchTarget(tester, const Key('stock_feed_photo_button'));
      _expectMinTouchTarget(tester, const Key('stock_feed_pdf_button'));
      _expectMinTouchTarget(tester, const Key('stock_feed_excel_button'));
    });

    testWidgets('bouton de validation (révision OCR)', (tester) async {
      await _pumpReview(tester);
      _expectMinTouchTarget(tester, const Key('review_commit_button'));
    });

    testWidgets('sélecteurs de type + envoi (requête IA)', (tester) async {
      await _pumpRagQuery(tester);
      _expectMinTouchTarget(tester, const Key('rag_type_document'));
      _expectMinTouchTarget(tester, const Key('rag_type_data'));
      _expectMinTouchTarget(tester, const Key('rag_send_button'));
    });

    testWidgets('choix + bouton Terminer (onboarding)', (tester) async {
      await _pumpOnboarding(tester);
      _expectMinTouchTarget(
        tester,
        const Key('onb_choice_business_type_retail'),
      );
      _expectMinTouchTarget(tester, const Key('onb_submit'));
    });
  });

  group('R17.3 — Bouton_Micro ≥ 96 dp sur les écrans de requête IA', () {
    testWidgets('le Bouton_Micro expose une cible ≥ 96×96 dp', (tester) async {
      await _pumpRagQuery(tester);

      final size = tester.getSize(find.byKey(const Key('rag_mic_button')));
      expect(
        size.width,
        greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp),
      );
      expect(
        size.height,
        greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp),
      );
    });
  });

  group('R17.5 — libellés, invites et messages en français', () {
    testWidgets('alimentation du stock : titre et intro FR', (tester) async {
      await _pumpStockFeed(tester);
      expect(find.text('Alimentation du stock'), findsOneWidget);
      expect(find.byKey(const Key('stock_feed_intro')), findsOneWidget);
      expect(find.text('Photographier une facture'), findsOneWidget);
      expect(find.text('Importer un PDF'), findsOneWidget);
      expect(find.text('Importer un fichier Excel'), findsOneWidget);
    });

    testWidgets('révision OCR : titre et bouton de validation FR',
        (tester) async {
      await _pumpReview(tester);
      expect(find.text('Révision de la facture'), findsOneWidget);
      expect(find.text('Valider l’entrée en stock'), findsOneWidget);
    });

    testWidgets('requête IA : titre et invite micro FR', (tester) async {
      await _pumpRagQuery(tester);
      expect(find.text(RagQueryScreen.title), findsOneWidget);
      expect(find.text('Assistant intelligent'), findsOneWidget);
      expect(find.text(RagQueryScreen.micPromptLabel), findsOneWidget);
      expect(find.text('Documents'), findsOneWidget);
      expect(find.text('Données'), findsOneWidget);
    });

    testWidgets('onboarding : titre, intro et bouton Terminer FR',
        (tester) async {
      await _pumpOnboarding(tester);
      expect(find.text('Bienvenue'), findsOneWidget);
      expect(find.text('Parlez-nous de votre commerce'), findsOneWidget);
      expect(find.text('Terminer'), findsOneWidget);
    });
  });
}
