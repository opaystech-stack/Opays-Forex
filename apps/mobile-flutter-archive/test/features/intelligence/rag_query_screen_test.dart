import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/features/intelligence/application/rag_query_controller.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/rag_repository.dart';
import 'package:opaysbiz/features/intelligence/presentation/rag_query_screen.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Widget tests de l'écran de Requete_IA (tâche 9.4) :
/// - Bouton_Micro ≥ 96 dp (R17.3) ;
/// - soumission d'une question textuelle ⇒ affichage de la Reponse_IA ;
/// - Requete_IA vocale ⇒ réponse marquée comme énoncée (TTS, R3.5).
void main() {
  Future<void> pumpScreen(WidgetTester tester, RagRepository repository) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ragRepositoryProvider.overrideWithValue(repository),
        ],
        child: MaterialApp(
          theme: VoiceFirstTheme.light,
          home: const RagQueryScreen(),
        ),
      ),
    );
  }

  testWidgets('le Bouton_Micro expose une cible tactile ≥ 96×96 dp (R17.3)',
      (tester) async {
    await pumpScreen(tester, _FakeRagRepository());

    final micFinder = find.byKey(const Key('rag_mic_button'));
    expect(micFinder, findsOneWidget);

    final size = tester.getSize(micFinder);
    expect(size.width, greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp));
    expect(size.height, greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp));
  });

  testWidgets('soumettre une question textuelle affiche la Reponse_IA',
      (tester) async {
    final repo = _FakeRagRepository(
      answer: const ReponseIa(answer: 'Vous avez 12 articles en stock.'),
    );
    await pumpScreen(tester, repo);

    await tester.enterText(
      find.byKey(const Key('rag_question_field')),
      'Combien d’articles en stock ?',
    );
    await tester.tap(find.byKey(const Key('rag_send_button')));
    await tester.pumpAndSettle();

    expect(repo.lastQuestion, 'Combien d’articles en stock ?');
    expect(repo.lastSpoken, isFalse);
    expect(find.byKey(const Key('rag_answer_view')), findsOneWidget);
    expect(find.text('Vous avez 12 articles en stock.'), findsOneWidget);
    // Question textuelle : aucune restitution vocale (pas d'icône énoncé).
    expect(find.byKey(const Key('rag_answer_spoken')), findsNothing);
  });

  testWidgets('une Requete_IA vocale marque la réponse comme énoncée (R3.5)',
      (tester) async {
    final repo = _FakeRagRepository(
      transcript: 'Quel est mon chiffre du jour ?',
      answer: const ReponseIa(answer: 'Votre chiffre du jour est 45 000 FC.'),
    );
    await pumpScreen(tester, repo);

    await tester.tap(find.byKey(const Key('rag_mic_button')));
    await tester.pumpAndSettle();

    expect(repo.capturedSpoken, isTrue);
    expect(repo.lastQuestion, 'Quel est mon chiffre du jour ?');
    expect(repo.lastSpoken, isTrue);
    expect(find.byKey(const Key('rag_answer_spoken')), findsOneWidget);
    expect(find.text('Votre chiffre du jour est 45 000 FC.'), findsOneWidget);
  });

  testWidgets('une dictée vide affiche une invite française sans réponse',
      (tester) async {
    final repo = _FakeRagRepository(transcript: null);
    await pumpScreen(tester, repo);

    await tester.tap(find.byKey(const Key('rag_mic_button')));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('rag_query_message')), findsOneWidget);
    expect(find.byKey(const Key('rag_answer_view')), findsNothing);
  });
}

/// Fake [RagRepository] : court-circuite tout réseau/vocal réel en surchargeant
/// les méthodes utilisées par le [RagQueryController]. Les dépendances passées
/// au constructeur parent ne sont jamais sollicitées.
class _FakeRagRepository extends RagRepository {
  _FakeRagRepository({
    this.transcript = 'question vocale',
    this.answer = const ReponseIa(answer: 'Réponse de test.'),
  }) : super(
          apiClient: IntelligenceApiClient(
            baseUrl: 'http://localhost:3000',
            tokenStore: SecureTokenStore(storage: _InMemorySecureStorage()),
          ),
          ttsProvider: _NoopTts(),
          sttProvider: _NoopStt(),
        );

  /// Transcription retournée par [captureSpokenQuestion] (`null` ⇒ dictée vide).
  final String? transcript;

  /// Reponse_IA retournée par [askDocument]/[askData].
  final ReponseIa answer;

  String? lastQuestion;
  bool? lastSpoken;
  bool capturedSpoken = false;

  @override
  Future<String?> captureSpokenQuestion({
    String localeId = kDefaultSttLocaleId,
  }) async {
    capturedSpoken = true;
    return transcript;
  }

  @override
  Future<ReponseIa> askDocument(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) async =>
      _respond(question, spoken);

  @override
  Future<ReponseIa> askData(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) async =>
      _respond(question, spoken);

  ReponseIa _respond(String question, bool spoken) {
    lastQuestion = question;
    lastSpoken = spoken;
    // Miroir du repository réel : une Requete_IA vocale est énoncée via le TTS,
    // ce que reflète l'indicateur `spoken` de la Reponse_IA (R3.5).
    return spoken ? answer.withSpoken(spoken: true) : answer;
  }
}

/// TTS no-op (jamais sollicité : les méthodes du fake sont surchargées).
class _NoopTts implements TtsProvider {
  @override
  Future<bool> isAvailable() async => false;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// STT no-op (jamais sollicité : les méthodes du fake sont surchargées).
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
    return Future<void>.value();
  }
}
