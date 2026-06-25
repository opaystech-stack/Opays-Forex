import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/rag_repository.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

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

/// Adaptateur HTTP scénarisé : route les réponses par chemin et enregistre les
/// requêtes (chemin, méthode, corps décodé) sans réseau réel.
class _ScriptedAdapter implements HttpClientAdapter {
  _ScriptedAdapter(this.responses);

  /// Réponses JSON par chemin (`/rag/ask`, `/rag/usage`, `/rag/documents`).
  final Map<String, Map<String, dynamic>> responses;

  final List<String> paths = <String>[];
  final List<String> methods = <String>[];
  final List<String?> bodies = <String?>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.path);
    methods.add(options.method);
    String? body;
    if (requestStream != null) {
      final chunks = await requestStream.toList();
      final bytes = chunks.expand((c) => c).toList();
      try {
        body = utf8.decode(bytes);
      } catch (_) {
        body = null;
      }
    }
    bodies.add(body);

    final payload = responses[options.path] ?? const <String, dynamic>{};
    return ResponseBody.fromString(
      jsonEncode(payload),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Adaptateur HTTP qui simule une indisponibilité réseau (hors ligne).
class _OfflineAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    throw DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
      error: 'no network',
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Faux TTS enregistreur : capture les textes énoncés, disponibilité réglable.
class _RecordingTts implements TtsProvider {
  _RecordingTts({this.available = true});

  bool available;
  final List<String> spokenTexts = <String>[];
  final List<String> locales = <String>[];

  @override
  Future<bool> isAvailable() async => available;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {
    spokenTexts.add(text);
    locales.add(localeId);
  }

  @override
  Future<void> stop() async {}
}

/// Faux STT scénarisé : émet des événements partiels puis l'événement final.
class _ScriptedStt implements SttProvider {
  _ScriptedStt({this.available = true, this.events = const <TranscriptEvent>[]});

  bool available;
  List<TranscriptEvent> events;
  bool stopped = false;

  @override
  Future<bool> isAvailable() async => available;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) async* {
    for (final event in events) {
      yield event;
    }
  }

  @override
  Future<void> stop() async => stopped = true;
}

Future<IntelligenceApiClient> _client(HttpClientAdapter adapter) async {
  final store = SecureTokenStore(storage: _InMemorySecureStorage());
  await store.writeAccessToken('tk-test-token');
  final client = IntelligenceApiClient(
    baseUrl: 'http://localhost:3000',
    tokenStore: store,
  );
  client.dio.httpClientAdapter = adapter;
  return client;
}

void main() {
  group('RagRepository — POST /rag/ask (R3.5, R7.2)', () {
    test('askDocument : round-trip + restitution vocale (TTS énoncé)',
        () async {
      final adapter = _ScriptedAdapter({
        '/rag/ask': {
          'answer': 'Votre politique de retour est de 30 jours.',
          'sources': ['doc-1', 'doc-2'],
          'empty': false,
        },
      });
      final tts = _RecordingTts();
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: tts,
        sttProvider: _ScriptedStt(),
      );

      final answer = await repo.askDocument(
        'politique de retour ?',
        spoken: true,
      );

      // Reponse_IA affichable.
      expect(answer.answer, 'Votre politique de retour est de 30 jours.');
      expect(answer.sources, ['doc-1', 'doc-2']);
      expect(answer.empty, isFalse);
      // Restituée à la voix via le TtsProvider (R3.5).
      expect(answer.spoken, isTrue);
      expect(tts.spokenTexts, hasLength(1));
      expect(tts.spokenTexts.single, answer.answer);

      // Seul le texte de la Requete_IA est transmis (R7.2) au bon endpoint.
      expect(adapter.paths.single, '/rag/ask');
      expect(adapter.methods.single, 'POST');
      final body = jsonDecode(adapter.bodies.single!) as Map<String, dynamic>;
      expect(body['question'], 'politique de retour ?');
      expect(body['type'], 'document');
    });

    test('askData : non vocal ⇒ pas de TTS, type data transmis', () async {
      final adapter = _ScriptedAdapter({
        '/rag/ask': {
          'answer': '3 ventes à crédit en attente.',
          'empty': false,
        },
      });
      final tts = _RecordingTts();
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: tts,
        sttProvider: _ScriptedStt(),
      );

      final answer = await repo.askData('ventes à crédit en attente ?');

      expect(answer.answer, '3 ventes à crédit en attente.');
      expect(answer.spoken, isFalse);
      expect(tts.spokenTexts, isEmpty);
      final body = jsonDecode(adapter.bodies.single!) as Map<String, dynamic>;
      expect(body['type'], 'data');
    });

    test('réponse vide ⇒ empty=true, aucune restitution vocale', () async {
      final adapter = _ScriptedAdapter({
        '/rag/ask': {'answer': '', 'empty': true},
      });
      final tts = _RecordingTts();
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: tts,
        sttProvider: _ScriptedStt(),
      );

      final answer = await repo.askDocument('question inconnue', spoken: true);

      expect(answer.empty, isTrue);
      expect(answer.answer, isEmpty);
      expect(answer.spoken, isFalse);
      expect(tts.spokenTexts, isEmpty);
    });

    test('TTS indisponible ⇒ affichage conservé, spoken=false (gracieux)',
        () async {
      final adapter = _ScriptedAdapter({
        '/rag/ask': {'answer': 'Réponse', 'empty': false},
      });
      final tts = _RecordingTts(available: false);
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: tts,
        sttProvider: _ScriptedStt(),
      );

      final answer = await repo.askDocument('q', spoken: true);

      expect(answer.answer, 'Réponse');
      expect(answer.spoken, isFalse);
      expect(tts.spokenTexts, isEmpty);
    });

    test('parsing robuste : champs absents/mal typés ⇒ valeurs sûres',
        () async {
      final adapter = _ScriptedAdapter({
        '/rag/ask': {
          'answer': 42, // mal typé
          'sources': ['ok', 7, null, '  '],
        },
      });
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(),
      );

      final answer = await repo.askData('q');

      expect(answer.answer, isEmpty); // 42 non-String ⇒ ''
      expect(answer.empty, isTrue); // dérivé de l'absence de texte
      expect(answer.sources, ['ok']); // seuls les non-vides retenus
    });
  });

  group('RagRepository — GET /rag/usage (R2.5)', () {
    test('parse un quota fini', () async {
      final adapter = _ScriptedAdapter({
        '/rag/usage': {'usedBytes': 1024, 'quotaBytes': 52428800},
      });
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(),
      );

      final usage = await repo.usage();

      expect(adapter.paths.single, '/rag/usage');
      expect(adapter.methods.single, 'GET');
      expect(usage.usedBytes, 1024);
      expect(usage.quotaBytes, 52428800);
      expect(usage.isUnlimited, isFalse);
    });

    test('quotaBytes absent ⇒ illimité (Enterprise)', () async {
      final adapter = _ScriptedAdapter({
        '/rag/usage': {'usedBytes': 9000},
      });
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(),
      );

      final usage = await repo.usage();

      expect(usage.usedBytes, 9000);
      expect(usage.isUnlimited, isTrue);
      expect(usage.remainingBytes, isNull);
    });
  });

  group('RagRepository — POST /rag/documents (R1.2)', () {
    test('importDocument : appel multipart + résultat indexé', () async {
      final adapter = _ScriptedAdapter({
        '/rag/documents': {
          'documentId': 'doc-99',
          'status': 'INDEXED',
          'usage': {'usedBytes': 2048, 'quotaBytes': 52428800},
        },
      });
      final repo = RagRepository(
        apiClient: await _client(adapter),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(),
      );

      final upload = RagDocumentUpload(
        bytes: Uint8List.fromList(utf8.encode('contenu du document')),
        filename: 'politique.pdf',
        contentType: 'application/pdf',
      );
      final result = await repo.importDocument(upload, storeId: 'store-1');

      expect(adapter.paths.single, '/rag/documents');
      expect(adapter.methods.single, 'POST');
      // Le store_id et le nom du fichier figurent dans le corps multipart.
      expect(adapter.bodies.single, contains('store-1'));
      expect(adapter.bodies.single, contains('politique.pdf'));

      expect(result.documentId, 'doc-99');
      expect(result.isIndexed, isTrue);
      expect(result.usage?.usedBytes, 2048);
    });
  });

  group('RagRepository — hors ligne (R7.4)', () {
    test('appel sans réseau ⇒ RagException isOffline + message FR', () async {
      final repo = RagRepository(
        apiClient: await _client(_OfflineAdapter()),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(),
      );

      expect(
        () => repo.askDocument('q'),
        throwsA(
          isA<RagException>()
              .having((e) => e.isOffline, 'isOffline', isTrue)
              .having((e) => e.message, 'message', contains('Internet')),
        ),
      );
    });
  });

  group('RagRepository — capture vocale via SttProvider (R7.2, R7.6)', () {
    test("retourne le texte final transcrit sur l'appareil", () async {
      final repo = RagRepository(
        apiClient: await _client(_ScriptedAdapter(const {})),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(
          events: const [
            TranscriptEvent.partial('combien'),
            TranscriptEvent.finalized("combien de ventes aujourd'hui"),
          ],
        ),
      );

      final text = await repo.captureSpokenQuestion();

      expect(text, "combien de ventes aujourd'hui");
    });

    test('STT indisponible ⇒ null', () async {
      final repo = RagRepository(
        apiClient: await _client(_ScriptedAdapter(const {})),
        ttsProvider: _RecordingTts(),
        sttProvider: _ScriptedStt(available: false),
      );

      expect(await repo.captureSpokenQuestion(), isNull);
    });
  });
}
