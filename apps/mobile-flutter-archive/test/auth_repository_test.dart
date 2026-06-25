import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';

/// Adaptateur HTTP factice : renvoie une réponse canalisée par chemin, sans
/// réseau réel. Permet de tester [ApiAuthRepository] de façon hermétique.
class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.handler);

  /// Associe (méthode, chemin) → (statut, corps JSON).
  final ({int status, Map<String, dynamic> body}) Function(RequestOptions)
      handler;

  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastRequest = options;
    final res = handler(options);
    return ResponseBody.fromString(
      jsonEncode(res.body),
      res.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

ApiClient _clientWith(_FakeAdapter adapter) {
  final client = ApiClient(baseUrl: 'http://localhost:3000');
  client.dio.httpClientAdapter = adapter;
  return client;
}

void main() {
  group('ApiAuthRepository.register', () {
    test('succès : persiste le jeton et le renvoie', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 201, body: {'accessToken': 'tok-123'}),
      );
      final api = _clientWith(adapter);
      final repo = ApiAuthRepository(api);

      final token = await repo.register(
        const RegisterInput(
          businessName: 'Boutique Test',
          name: 'Alice',
          phone: '+243810000001',
          password: 'motdepasse123',
        ),
      );

      expect(token, 'tok-123');
      expect(adapter.lastRequest?.path, '/auth/register');
      // Le jeton est persisté → session valide.
      expect(await repo.hasValidSession(), isTrue);
    });

    test('conflit 409 → AccountAlreadyExistsException, aucun jeton conservé',
        () async {
      final adapter = _FakeAdapter(
        (_) => (status: 409, body: {'message': 'déjà enregistré'}),
      );
      final api = _clientWith(adapter);
      final repo = ApiAuthRepository(api);

      await expectLater(
        repo.register(
          const RegisterInput(
            businessName: 'Boutique Test',
            name: 'Bob',
            phone: '+243810000002',
            password: 'motdepasse123',
          ),
        ),
        throwsA(isA<AccountAlreadyExistsException>()),
      );
      expect(await repo.hasValidSession(), isFalse);
    });
  });

  group('ApiAuthRepository.login', () {
    test('succès : persiste le jeton et le renvoie', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 200, body: {'accessToken': 'tok-login'}),
      );
      final api = _clientWith(adapter);
      final repo = ApiAuthRepository(api);

      final token = await repo.login(
        phone: '+243810000003',
        password: 'motdepasse123',
      );

      expect(token, 'tok-login');
      expect(adapter.lastRequest?.path, '/auth/login');
      expect(await repo.hasValidSession(), isTrue);
    });

    test('jeton manquant dans la réponse → exception', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 200, body: <String, dynamic>{}),
      );
      final api = _clientWith(adapter);
      final repo = ApiAuthRepository(api);

      await expectLater(
        repo.login(phone: '+243810000004', password: 'x'),
        throwsA(isA<Exception>()),
      );
    });
  });

  group('ApiAuthRepository.hasValidSession / logout', () {
    test('aucune session au départ', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 200, body: {'accessToken': 'tok'}),
      );
      final repo = ApiAuthRepository(_clientWith(adapter));
      expect(await repo.hasValidSession(), isFalse);
    });

    test('logout purge la session', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 200, body: {'accessToken': 'tok'}),
      );
      final repo = ApiAuthRepository(_clientWith(adapter));

      await repo.login(phone: '+243810000005', password: 'x');
      expect(await repo.hasValidSession(), isTrue);

      await repo.logout();
      expect(await repo.hasValidSession(), isFalse);
    });
  });
}
