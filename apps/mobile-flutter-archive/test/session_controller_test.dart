import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/auth/application/session_controller.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';

/// Faux dépôt d'authentification configurable pour piloter les scénarios de
/// reprise et de connexion sans réseau réel.
class _FakeAuthRepository implements AuthRepository {
  _FakeAuthRepository({
    this.validSession = false,
    this.loginError,
  });

  /// Valeur renvoyée par [hasValidSession].
  bool validSession;

  /// Si non nul, [login] lève cette erreur ; sinon la connexion réussit.
  Object? loginError;

  int logoutCalls = 0;
  int loginCalls = 0;

  @override
  Future<String> register(RegisterInput input) async => 'tok-register';

  @override
  Future<String> login(
      {required String phone, required String password}) async {
    loginCalls++;
    final error = loginError;
    if (error != null) throw error;
    validSession = true;
    return 'tok-login';
  }

  @override
  Future<bool> hasValidSession() async => validSession;

  @override
  Future<void> logout() async {
    logoutCalls++;
    validSession = false;
  }
}

DioException _dio(DioExceptionType type, {int? status}) {
  final options = RequestOptions(path: '/auth/login');
  return DioException(
    requestOptions: options,
    type: type,
    response: status == null
        ? null
        : Response<dynamic>(requestOptions: options, statusCode: status),
  );
}

ProviderContainer _containerWith(_FakeAuthRepository repo) {
  final container = ProviderContainer(
    overrides: [authRepositoryProvider.overrideWithValue(repo)],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('SessionController — reprise de session (R2.4)', () {
    test('session valide existante → authenticated', () async {
      final repo = _FakeAuthRepository(validSession: true);
      final container = _containerWith(repo);

      // Déclenche la construction + reprise asynchrone.
      container.read(sessionControllerProvider);
      await container.read(sessionControllerProvider.notifier).whenResumed;

      expect(
        container.read(sessionControllerProvider).status,
        SessionStatus.authenticated,
      );
    });

    test('aucune session → unauthenticated', () async {
      final repo = _FakeAuthRepository(validSession: false);
      final container = _containerWith(repo);

      container.read(sessionControllerProvider);
      await container.read(sessionControllerProvider.notifier).whenResumed;

      expect(
        container.read(sessionControllerProvider).status,
        SessionStatus.unauthenticated,
      );
    });
  });

  group('SessionController — connexion réussie (R2.2)', () {
    test('signIn succès → authenticated, sans erreur', () async {
      final repo = _FakeAuthRepository(validSession: false);
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      final ok =
          await controller.signIn(phone: '+243810000001', password: 'secret');

      expect(ok, isTrue);
      final state = container.read(sessionControllerProvider);
      expect(state.status, SessionStatus.authenticated);
      expect(state.submitting, isFalse);
      expect(state.errorMessage, isNull);
    });
  });

  group('SessionController — échec de connexion (R2.3)', () {
    test('identifiants rejetés (401) → message générique, aucun token conservé',
        () async {
      final repo = _FakeAuthRepository(
        validSession: false,
        loginError: _dio(DioExceptionType.badResponse, status: 401),
      );
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      final ok =
          await controller.signIn(phone: '+243810000001', password: 'mauvais');

      expect(ok, isFalse);
      final state = container.read(sessionControllerProvider);
      // Reste non authentifié → maintenu sur l'écran de connexion.
      expect(state.status, SessionStatus.unauthenticated);
      expect(state.submitting, isFalse);
      // Message générique : ne révèle pas quel champ est incorrect.
      expect(
          state.errorMessage, 'Numéro de téléphone ou mot de passe incorrect');
      // Aucun token conservé : purge défensive effectuée.
      expect(repo.logoutCalls, greaterThanOrEqualTo(1));
      expect(await repo.hasValidSession(), isFalse);
    });

    test('erreur réseau → message serveur injoignable, non authentifié',
        () async {
      final repo = _FakeAuthRepository(
        validSession: false,
        loginError: _dio(DioExceptionType.connectionError),
      );
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      final ok =
          await controller.signIn(phone: '+243810000001', password: 'secret');

      expect(ok, isFalse);
      final state = container.read(sessionControllerProvider);
      expect(state.status, SessionStatus.unauthenticated);
      expect(state.errorMessage, contains('Impossible de joindre le serveur'));
    });

    test('erreur inattendue (non-Dio) → message générique, aucun token',
        () async {
      final repo = _FakeAuthRepository(
        validSession: false,
        loginError: StateError('boom'),
      );
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      final ok =
          await controller.signIn(phone: '+243810000001', password: 'secret');

      expect(ok, isFalse);
      final state = container.read(sessionControllerProvider);
      expect(state.status, SessionStatus.unauthenticated);
      expect(state.errorMessage, isNotNull);
      expect(repo.logoutCalls, greaterThanOrEqualTo(1));
    });
  });

  group('SessionController — signOut / markAuthenticated', () {
    test('signOut → unauthenticated et purge', () async {
      final repo = _FakeAuthRepository(validSession: true);
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      await controller.signOut();

      expect(container.read(sessionControllerProvider).status,
          SessionStatus.unauthenticated);
      expect(repo.logoutCalls, greaterThanOrEqualTo(1));
    });

    test('markAuthenticated → authenticated', () async {
      final repo = _FakeAuthRepository(validSession: false);
      final container = _containerWith(repo);
      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      controller.markAuthenticated();

      expect(container.read(sessionControllerProvider).status,
          SessionStatus.authenticated);
    });
  });
}
