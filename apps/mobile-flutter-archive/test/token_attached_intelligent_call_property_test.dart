import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/secure_token_auth_interceptor.dart';

/// Test de propriété — Feature: intelligent-stock-rag-ocr, Property 23.
///
/// **Property 23 : Token joint à chaque appel intelligent.**
/// Pour tout appel au Backend relatif à une fonction intelligente émis pendant
/// une session authentifiée, la requête inclut le token d'authentification du
/// Tenant dans l'en-tête d'autorisation. Corollaire de sécurité (R16.3) : la
/// valeur brute du token n'apparaît jamais dans les journaux émis.
///
/// **Validates: Requirements 16.4**
///
/// Cible sous test : [IntelligenceApiClient] + [SecureTokenAuthInterceptor]
/// (couche `data` de la feature `intelligence`). On instrumente la couche HTTP
/// avec un adaptateur d'enregistrement ([_RecordingAdapter]) qui capture, sans
/// réseau réel, l'en-tête `Authorization` de chaque requête sortante. Le token
/// provient du [SecureTokenStore] (point d'accès exclusif), alimenté par un
/// stockage sécurisé en mémoire. Bibliothèque PBT : `glados` (≥ 100 itérations).
///
/// ## Stratégie de génération (générateur intelligent)
/// - Token : valeur **opaque, non vide et distinctive** (préfixe `tk-` jamais
///   présent dans les libellés HTTP ni dans le remplaçant de redaction `***`),
///   afin que la détection de fuite reste interprétable.
/// - Appels intelligents : une **liste non vide** de requêtes arbitraires
///   couvrant les endpoints intelligents réels (`/rag/ask`, `/rag/documents`,
///   `/rag/usage`, `/ai/ocr/invoice`) et les méthodes `GET`/`POST`, avec ou
///   sans corps. On vérifie l'invariant sur **chaque** requête émise.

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

/// Adaptateur HTTP factice : enregistre, pour chaque requête, le chemin et la
/// valeur de l'en-tête `Authorization` observée côté transport. Renvoie 200.
class _RecordingAdapter implements HttpClientAdapter {
  /// En-têtes `Authorization` observés, dans l'ordre d'émission (null si absent).
  final List<String?> authHeaders = <String?>[];

  /// Chemins appelés, dans l'ordre d'émission.
  final List<String> paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.path);
    authHeaders.add(
      options.headers[SecureTokenAuthInterceptor.authorizationHeader]
          ?.toString(),
    );
    return ResponseBody.fromString(
      jsonEncode(const <String, dynamic>{'ok': true}),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Une requête intelligente arbitraire (méthode + chemin + corps optionnel).
class _IntelligentRequest {
  const _IntelligentRequest({
    required this.method,
    required this.path,
    required this.body,
  });

  final String method;
  final String path;
  final Object? body;

  @override
  String toString() => '$method $path';
}

const List<String> _intelligentPaths = <String>[
  '/rag/ask',
  '/rag/documents',
  '/rag/usage',
  '/ai/ocr/invoice',
];

const String _tokenAlphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~+/';

extension _Property23Any on Any {
  /// Token d'accès arbitraire, non vide et distinctif (préfixe `tk-`).
  Generator<String> get accessToken => nonEmptyList(
        choose(_tokenAlphabet.split('')),
      ).map((chars) => 'tk-${chars.join()}');

  /// Une requête intelligente arbitraire.
  Generator<_IntelligentRequest> get intelligentRequest =>
      choose(_intelligentPaths).bind(
        (path) => choose(const ['GET', 'POST']).bind(
          (method) => choose(const [true, false]).map(
            (withBody) => _IntelligentRequest(
              method: method,
              path: path,
              body: withBody ? <String, dynamic>{'question': 'résumé ventes'} : null,
            ),
          ),
        ),
      );

  /// Une liste non vide d'appels intelligents (session active = au moins 1).
  Generator<List<_IntelligentRequest>> get intelligentRequests =>
      nonEmptyList(intelligentRequest);
}

void main() {
  // Feature: intelligent-stock-rag-ocr, Property 23
  //
  // Property 23 — Token joint à chaque appel intelligent.
  // Pour toute session authentifiée (token non vide stocké) et toute série
  // d'appels intelligents, chaque requête sortante porte l'en-tête
  // `Authorization: Bearer <token>`. Par ailleurs, aucun journal émis ne
  // contient la valeur brute du token (R16.3).
  //
  // Validates: Requirements 16.4
  Glados2<String, List<_IntelligentRequest>>(
    any.accessToken,
    any.intelligentRequests,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 23',
    (String token, List<_IntelligentRequest> requests) async {
      // Session authentifiée : le token est conservé via le point d'accès
      // exclusif (SecureTokenStore), jamais en clair ailleurs.
      final store = SecureTokenStore(storage: _InMemorySecureStorage());
      await store.writeAccessToken(token);

      final adapter = _RecordingAdapter();
      final logs = <String>[];
      final client = IntelligenceApiClient(
        baseUrl: 'http://localhost:3000',
        tokenStore: store,
        logSink: logs.add,
      );
      client.dio.httpClientAdapter = adapter;

      for (final req in requests) {
        await client.dio.request<dynamic>(
          req.path,
          data: req.body,
          options: Options(method: req.method),
        );
      }

      // (R16.4) Chaque appel intelligent porte exactement le token stocké.
      expect(adapter.authHeaders.length, requests.length);
      for (var i = 0; i < adapter.authHeaders.length; i++) {
        expect(
          adapter.authHeaders[i],
          'Bearer $token',
          reason: 'Token absent/incorrect sur ${requests[i]} '
              '(en-tête observé : ${adapter.authHeaders[i]}).',
        );
      }

      // (R16.3) Aucun journal émis ne révèle la valeur brute du token.
      for (final line in logs) {
        expect(
          line.contains(token),
          isFalse,
          reason: 'Fuite du token dans un journal : $line',
        );
      }
    },
  );
}
