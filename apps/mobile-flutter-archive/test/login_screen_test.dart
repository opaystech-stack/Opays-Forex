import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';
import 'package:opaysbiz/features/auth/presentation/login_screen.dart';

/// Faux dépôt d'authentification qui échoue toujours avec l'erreur fournie.
class _ThrowingAuthRepository implements AuthRepository {
  _ThrowingAuthRepository(this.error);

  final Object error;

  @override
  Future<String> register(RegisterInput input) async {
    throw error;
  }

  @override
  Future<String> login({required String phone, required String password}) async {
    throw error;
  }

  @override
  Future<bool> hasValidSession() async => false;

  @override
  Future<void> logout() async {}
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

Future<void> _pumpLogin(WidgetTester tester, Object error) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(_ThrowingAuthRepository(error)),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        home: const LoginScreen(),
      ),
    ),
  );
}

Future<void> _submit(WidgetTester tester) async {
  await tester.enterText(find.byKey(const Key('login_phone')), '+243810000001');
  await tester.enterText(find.byKey(const Key('login_password')), 'secret123');
  await tester.tap(find.byKey(const Key('login_submit')));
  await tester.pumpAndSettle();
}

void main() {
  group('LoginScreen — affichage des erreurs', () {
    testWidgets('401 → message identifiants incorrects + spinner arrêté',
        (tester) async {
      await _pumpLogin(tester, _dio(DioExceptionType.badResponse, status: 401));
      await _submit(tester);

      expect(
        find.text('Numéro de téléphone ou mot de passe incorrect'),
        findsOneWidget,
      );
      // Le spinner s'est arrêté : le bouton redonne la main à l'utilisateur.
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.text('Se connecter'), findsOneWidget);
    });

    testWidgets('timeout de connexion → message serveur injoignable',
        (tester) async {
      await _pumpLogin(tester, _dio(DioExceptionType.connectionTimeout));
      await _submit(tester);

      expect(
        find.textContaining('Impossible de joindre le serveur'),
        findsOneWidget,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
    });

    testWidgets('erreur réseau (connectionError) → message serveur injoignable',
        (tester) async {
      await _pumpLogin(tester, _dio(DioExceptionType.connectionError));
      await _submit(tester);

      expect(
        find.textContaining('Impossible de joindre le serveur'),
        findsOneWidget,
      );
    });

    testWidgets('erreur inattendue (non-Dio) → message générique, pas de silence',
        (tester) async {
      await _pumpLogin(tester, StateError('boom'));
      await _submit(tester);

      expect(find.byKey(const Key('login_error')), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
    });
  });
}
