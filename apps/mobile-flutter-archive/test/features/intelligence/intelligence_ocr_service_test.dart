import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_ocr_service.dart';

/// Tests unitaires — `IntelligenceOcrService` (task 7.1, R10.2/R10.4/R10.5).
///
/// On exerce les trois issues du contrat `extract(file)` de façon hermétique
/// (sans réseau réel) en instrumentant la couche HTTP du [IntelligenceApiClient]
/// avec un `HttpClientAdapter` Dio factice :
/// - **succès** : la réponse `POST /ai/ocr/invoice` est mappée en
///   `BrouillonAlimentation` non vide (R10.2, R10.3) ;
/// - **hors réseau** : une erreur de connexion ⇒ mise en `File_Sync` (queue
///   factice) + message français non bloquant (R10.4) ;
/// - **extraction vide** : réponse sans Article_Extrait ⇒ message français
///   réessayer/saisie manuelle (R10.5).
/// Un cas de robustesse (corps non fiable) et un cas d'échec Backend complètent
/// la couverture.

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

/// Adaptateur HTTP factice renvoyant un (statut, corps JSON) fixe et mémorisant
/// la dernière requête émise (pour vérifier le câblage `POST /ai/ocr/invoice`).
class _JsonAdapter implements HttpClientAdapter {
  _JsonAdapter(this.body, {this.status = 200});

  final Object? body;
  final int status;
  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastRequest = options;
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Adaptateur qui échoue par erreur de connexion → simule l'absence de réseau.
class _OfflineAdapter implements HttpClientAdapter {
  int calls = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls++;
    throw DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
    );
  }

  @override
  void close({bool force = false}) {}
}

/// `File_Sync` factice : enregistre les demandes d'extraction différées.
class _RecordingQueue implements OcrExtractionQueue {
  final List<PendingOcrExtraction> enqueued = <PendingOcrExtraction>[];

  @override
  Future<void> enqueue(PendingOcrExtraction extraction) async {
    enqueued.add(extraction);
  }
}

IntelligenceApiClient _clientWith(HttpClientAdapter adapter) {
  final client = IntelligenceApiClient(
    baseUrl: 'http://localhost:3000',
    tokenStore: SecureTokenStore(storage: _InMemorySecureStorage()),
  );
  client.dio.httpClientAdapter = adapter;
  return client;
}

OcrFileUpload _upload() => OcrFileUpload(
      bytes: Uint8List.fromList(<int>[0x25, 0x50, 0x44, 0x46]),
      filename: 'facture.pdf',
      contentType: 'application/pdf',
    );

void main() {
  group('IntelligenceOcrService.extract', () {
    test('succès : mappe la réponse OCR en Brouillon_Alimentation non vide',
        () async {
      final adapter = _JsonAdapter(<String, dynamic>{
        'currency': 'USD',
        'lines': <Map<String, dynamic>>[
          {'label': 'Robe', 'quantity': 3, 'unitPriceMinor': 1200},
          {'label': 'Foulard', 'quantity': 5, 'unitPriceMinor': 800},
        ],
      });
      final queue = _RecordingQueue();
      final service = HttpIntelligenceOcrService(
        apiClient: _clientWith(adapter),
        extractionQueue: queue,
      );

      final result = await service.extract(_upload(), storeId: 'store-1');

      expect(result.status, OcrExtractionStatus.success);
      expect(result.isSuccess, isTrue);
      expect(result.message, isNull);
      expect(result.draft, isNotNull);
      expect(result.draft!.storeId, 'store-1');
      expect(result.draft!.items, hasLength(2));
      expect(result.draft!.items.first.label, 'Robe');
      expect(result.draft!.items.first.quantity, 3);
      expect(result.draft!.items.first.unitCost?.amountMinor, 1200);
      // Le bon endpoint est appelé et rien n'est mis en File_Sync (en ligne).
      expect(adapter.lastRequest?.path, HttpIntelligenceOcrService.endpoint);
      expect(adapter.lastRequest?.method, 'POST');
      expect(queue.enqueued, isEmpty);
    });

    test(
        'hors réseau : met la demande en File_Sync et retourne un message FR '
        'non bloquant', () async {
      final adapter = _OfflineAdapter();
      final queue = _RecordingQueue();
      final service = HttpIntelligenceOcrService(
        apiClient: _clientWith(adapter),
        extractionQueue: queue,
      );

      final result = await service.extract(_upload(), storeId: 'store-7');

      expect(result.status, OcrExtractionStatus.offlineQueued);
      expect(result.isSuccess, isFalse);
      expect(result.draft, isNull);
      expect(result.message, contains('réseau'));
      // Exactement une demande différée en File_Sync, fidèle à l'entrée.
      expect(queue.enqueued, hasLength(1));
      expect(queue.enqueued.single.storeId, 'store-7');
      expect(queue.enqueued.single.filename, 'facture.pdf');
      expect(queue.enqueued.single.bytes, _upload().bytes);
    });

    test('extraction vide : message FR réessayer/saisie manuelle', () async {
      final adapter = _JsonAdapter(<String, dynamic>{
        'currency': 'USD',
        'lines': <Map<String, dynamic>>[],
      });
      final queue = _RecordingQueue();
      final service = HttpIntelligenceOcrService(
        apiClient: _clientWith(adapter),
        extractionQueue: queue,
      );

      final result = await service.extract(_upload(), storeId: 'store-1');

      expect(result.status, OcrExtractionStatus.empty);
      expect(result.draft, isNull);
      expect(result.message, contains('manuellement'));
      expect(queue.enqueued, isEmpty);
    });

    test('robustesse : corps de réponse non fiable ⇒ extraction vide', () async {
      // Corps inattendu (liste au lieu d'un objet) : aucune exception, vide.
      final adapter = _JsonAdapter(<dynamic>['inattendu']);
      final queue = _RecordingQueue();
      final service = HttpIntelligenceOcrService(
        apiClient: _clientWith(adapter),
        extractionQueue: queue,
      );

      final result = await service.extract(_upload(), storeId: 'store-1');

      expect(result.status, OcrExtractionStatus.empty);
      expect(queue.enqueued, isEmpty);
    });

    test('échec Backend (500) : message FR réessayer/saisie manuelle', () async {
      final adapter = _JsonAdapter(
        const <String, dynamic>{'error': 'boom'},
        status: 500,
      );
      final queue = _RecordingQueue();
      final service = HttpIntelligenceOcrService(
        apiClient: _clientWith(adapter),
        extractionQueue: queue,
      );

      final result = await service.extract(_upload(), storeId: 'store-1');

      expect(result.status, OcrExtractionStatus.failed);
      expect(result.draft, isNull);
      expect(result.message, contains('échoué'));
      // Un échec de traitement n'est pas un cas hors réseau : pas de File_Sync.
      expect(queue.enqueued, isEmpty);
    });
  });
}
