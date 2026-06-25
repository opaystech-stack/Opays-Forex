import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/network/api_error.dart';

/// Stockage sécurisé indisponible (suffisant pour des tests réseau purs).
DioException _dio(DioExceptionType type, {int? status, Object? error}) {
  final options = RequestOptions(path: '/employees');
  return DioException(
    requestOptions: options,
    type: type,
    error: error,
    response: status == null
        ? null
        : Response<dynamic>(requestOptions: options, statusCode: status),
  );
}

/// Faux adaptateur HTTP renvoyant un statut fixe, sans réseau réel.
class _FixedStatusAdapter implements HttpClientAdapter {
  _FixedStatusAdapter(this.statusCode);

  final int statusCode;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return ResponseBody.fromString('', statusCode);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('mapApiErrorToFrenchMessage', () {
    test('403 (badResponse) → message « action non autorisée »', () {
      final msg = mapApiErrorToFrenchMessage(
        _dio(DioExceptionType.badResponse, status: 403),
      );
      expect(msg, ApiErrorMessages.forbidden);
      expect(msg, contains('non autorisée'));
      expect(msg, contains('rôle courant'));
    });

    test('AuthorizationException → message français porté par l_exception', () {
      const ex = AuthorizationException();
      expect(mapApiErrorToFrenchMessage(ex), ApiErrorMessages.forbidden);
    });

    test('DioException dont .error est AuthorizationException → forbidden', () {
      final wrapped = _dio(
        DioExceptionType.badResponse,
        status: 403,
        error: const AuthorizationException(),
      );
      expect(mapApiErrorToFrenchMessage(wrapped), ApiErrorMessages.forbidden);
    });

    test('timeout / connexion → message réseau', () {
      expect(
        mapApiErrorToFrenchMessage(_dio(DioExceptionType.connectionTimeout)),
        ApiErrorMessages.network,
      );
      expect(
        mapApiErrorToFrenchMessage(_dio(DioExceptionType.connectionError)),
        ApiErrorMessages.network,
      );
    });

    test('5xx → message serveur', () {
      expect(
        mapApiErrorToFrenchMessage(
          _dio(DioExceptionType.badResponse, status: 500),
        ),
        ApiErrorMessages.server,
      );
    });

    test('erreur inattendue (non-Dio) → message générique non vide', () {
      final msg = mapApiErrorToFrenchMessage(StateError('boom'));
      expect(msg, ApiErrorMessages.unknown);
      expect(msg.isNotEmpty, isTrue);
    });

    test('ne révèle jamais de détail technique sensible', () {
      // Réponse Backend contenant un détail interne : il ne doit pas fuiter.
      final options = RequestOptions(path: '/employees');
      final leaky = DioException(
        requestOptions: options,
        type: DioExceptionType.badResponse,
        response: Response<dynamic>(
          requestOptions: options,
          statusCode: 403,
          data: {'message': 'Forbidden: missing scope employees:write'},
        ),
      );
      final msg = mapApiErrorToFrenchMessage(leaky);
      expect(msg, ApiErrorMessages.forbidden);
      expect(msg.contains('scope'), isFalse);
      expect(msg.contains('Forbidden'), isFalse);
    });
  });

  group('isAuthorizationError', () {
    test('vrai pour AuthorizationException et 403, faux sinon', () {
      expect(isAuthorizationError(const AuthorizationException()), isTrue);
      expect(
        isAuthorizationError(_dio(DioExceptionType.badResponse, status: 403)),
        isTrue,
      );
      expect(
        isAuthorizationError(_dio(DioExceptionType.badResponse, status: 404)),
        isFalse,
      );
      expect(isAuthorizationError(null), isFalse);
      expect(isAuthorizationError(StateError('x')), isFalse);
    });
  });

  group('ApiClient — intercepteur 403', () {
    test('une réponse 403 est requalifiée en AuthorizationException', () async {
      final client = ApiClient(baseUrl: 'https://example.test');
      client.dio.httpClientAdapter = _FixedStatusAdapter(403);

      try {
        await client.dio.get<dynamic>('/employees');
        fail('Une DioException 403 était attendue.');
      } on DioException catch (e) {
        expect(e.response?.statusCode, 403);
        expect(e.error, isA<AuthorizationException>());
        expect(mapApiErrorToFrenchMessage(e), ApiErrorMessages.forbidden);
      }
    });

    test('une réponse 404 n_est pas requalifiée en AuthorizationException',
        () async {
      final client = ApiClient(baseUrl: 'https://example.test');
      client.dio.httpClientAdapter = _FixedStatusAdapter(404);

      try {
        await client.dio.get<dynamic>('/employees');
        fail('Une DioException 404 était attendue.');
      } on DioException catch (e) {
        expect(e.response?.statusCode, 404);
        expect(e.error, isNot(isA<AuthorizationException>()));
      }
    });
  });
}
