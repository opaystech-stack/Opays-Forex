import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';
import 'package:opaysbiz/features/auth/presentation/login_screen.dart';
import 'package:opaysbiz/features/auth/presentation/session_gate.dart';

/// Faux dépôt : contrôle la présence d'une session valide pour la reprise.
class _FakeAuthRepository implements AuthRepository {
  _FakeAuthRepository({required this.validSession});

  final bool validSession;

  @override
  Future<String> register(RegisterInput input) async => 'tok';

  @override
  Future<String> login(
          {required String phone, required String password}) async =>
      'tok';

  @override
  Future<bool> hasValidSession() async => validSession;

  @override
  Future<void> logout() async {}
}

Future<void> _pumpGate(WidgetTester tester,
    {required bool validSession}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider
            .overrideWithValue(_FakeAuthRepository(validSession: validSession)),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        home: const SessionGate(
          authenticatedChild: Scaffold(body: Text('ACCUEIL')),
        ),
      ),
    ),
  );
}

void main() {
  group('SessionGate — reprise de session (R2.4)', () {
    testWidgets("session valide → ouvre directement l'écran principal",
        (tester) async {
      await _pumpGate(tester, validSession: true);
      // Pendant la reprise, un écran de chargement bref est présenté.
      expect(find.text('Chargement…'), findsOneWidget);

      await tester.pumpAndSettle();

      expect(find.text('ACCUEIL'), findsOneWidget);
      expect(find.byType(LoginScreen), findsNothing);
    });

    testWidgets("aucune session → affiche l'écran de connexion",
        (tester) async {
      await _pumpGate(tester, validSession: false);
      await tester.pumpAndSettle();

      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text('ACCUEIL'), findsNothing);
    });
  });
}
