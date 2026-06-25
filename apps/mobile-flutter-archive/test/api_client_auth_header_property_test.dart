import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/network/api_client.dart';

/// Adaptateur HTTP factice : capture la dernière requête émise et renvoie une
/// réponse 200 vide, sans réseau réel. Permet d'observer les en-têtes injectés
/// par l'intercepteur Dio d'[ApiClient] de façon hermétique.
class _CapturingAdapter implements HttpClientAdapter {
  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastRequest = options;
    return ResponseBody.fromString(
      '{}',
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Méthodes HTTP réalistes pour un appel Backend authentifié.
const List<String> _httpMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/// Segments de chemin utilisés pour composer des chemins arbitraires.
const List<String> _pathSegments = [
  'products',
  'stock',
  'sales',
  'customers',
  'invoices',
  'users',
  'sync',
  'reports',
  'credits',
];

extension _AuthHeaderAny on Any {
  /// Un jeton de session non vide arbitraire (alphanumérique, base64-url-like).
  Generator<String> get sessionToken => nonEmptyList(
        choose(
          'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
              .split(''),
        ),
      ).map((chars) => chars.join());

  /// Une méthode HTTP arbitraire parmi celles supportées.
  Generator<String> get httpMethod => choose(_httpMethods);

  /// Un chemin d'API arbitraire, p. ex. `/products/sync` (1 à 3 segments).
  Generator<String> get apiPath => nonEmptyList(choose(_pathSegments))
      .map((segments) => '/${segments.take(3).join('/')}');
}

void main() {
  // Feature: mobile-merchant-suite, Property 21
  //
  // Property 21 — Token d'authentification sur chaque appel Backend.
  // Pour tout appel Backend (méthode + chemin arbitraires) émis pendant une
  // session authentifiée, la requête sortante inclut l'en-tête
  // `Authorization: Bearer <token>` porteur du jeton de session courant.
  //
  // Validates: Requirements 18.1
  Glados3<String, String, String>(
    any.sessionToken,
    any.httpMethod,
    any.apiPath,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test(
    'Feature: mobile-merchant-suite, Property 21',
    (token, method, path) async {
      final adapter = _CapturingAdapter();
      final client = ApiClient(baseUrl: 'http://localhost:3000');
      client.dio.httpClientAdapter = adapter;

      // Session authentifiée : un jeton est défini.
      await client.saveAccessToken(token);

      await client.dio.request<dynamic>(
        path,
        options: Options(method: method),
      );

      // Toute requête sortante porte le jeton de session dans l'en-tête.
      expect(adapter.lastRequest, isNotNull);
      expect(
        adapter.lastRequest!.headers['Authorization'],
        'Bearer $token',
      );
    },
  );
}
