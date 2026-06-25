import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';
import 'package:opaysbiz/features/auth/presentation/register_screen.dart';

/// Faux dépôt d'authentification : enregistre si `register` a été appelé, ce
/// qui permet de vérifier qu'aucun `POST /auth/register` n'est émis tant que la
/// validation côté client (R1.5) échoue.
class _RecordingAuthRepository implements AuthRepository {
  bool registerCalled = false;
  RegisterInput? lastInput;

  @override
  Future<String> register(RegisterInput input) async {
    registerCalled = true;
    lastInput = input;
    return 'tok-test';
  }

  @override
  Future<String> login(
          {required String phone, required String password}) async =>
      'tok-test';

  @override
  Future<bool> hasValidSession() async => false;

  @override
  Future<void> logout() async {}
}

Future<void> _pumpRegister(
  WidgetTester tester,
  AuthRepository repo,
) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [authRepositoryProvider.overrideWithValue(repo)],
      child: MaterialApp(
        theme: AppTheme.light,
        // Route `/home` factice pour absorber la redirection en cas de succès.
        routes: {'/home': (_) => const Scaffold(body: Text('home'))},
        home: const RegisterScreen(),
      ),
    ),
  );
}

Future<void> _fill(
  WidgetTester tester, {
  required String business,
  required String name,
  required String phone,
  required String password,
}) async {
  await tester.enterText(find.byKey(const Key('register_business')), business);
  await tester.enterText(find.byKey(const Key('register_name')), name);
  await tester.enterText(find.byKey(const Key('register_phone')), phone);
  await tester.enterText(find.byKey(const Key('register_password')), password);
}

void main() {
  group('RegisterScreen — validation côté client (R1.5)', () {
    testWidgets(
        'formulaire vide → champs signalés en français, aucun POST /auth/register',
        (tester) async {
      final repo = _RecordingAuthRepository();
      await _pumpRegister(tester, repo);

      await tester.tap(find.byKey(const Key('register_submit')));
      await tester.pump();

      // R1.5 : la soumission est bloquée, aucun appel réseau émis.
      expect(repo.registerCalled, isFalse);

      // Chaque champ obligatoire est signalé en français.
      expect(
          find.text("Le nom de l'entreprise est obligatoire."), findsOneWidget);
      expect(find.text('Le nom est obligatoire.'), findsOneWidget);
      expect(
          find.text('Le numéro de téléphone est obligatoire.'), findsOneWidget);
      expect(find.text('Le mot de passe est obligatoire.'), findsOneWidget);
    });

    testWidgets(
        'téléphone au mauvais format → champ téléphone signalé, aucun POST',
        (tester) async {
      final repo = _RecordingAuthRepository();
      await _pumpRegister(tester, repo);

      await _fill(
        tester,
        business: 'Boutique Kin',
        name: 'Amani',
        phone: '0812345678', // format local invalide
        password: 'motdepasse',
      );
      await tester.tap(find.byKey(const Key('register_submit')));
      await tester.pump();

      expect(repo.registerCalled, isFalse);
      expect(
        find.text(
          'Le numéro de téléphone doit être au format international (ex. +243...).',
        ),
        findsOneWidget,
      );
    });

    testWidgets(
        'formulaire valide → un seul POST /auth/register avec les champs nettoyés',
        (tester) async {
      final repo = _RecordingAuthRepository();
      await _pumpRegister(tester, repo);

      await _fill(
        tester,
        business: '  Boutique Kin  ',
        name: '  Amani  ',
        phone: '  +243 81 234 5678  ',
        password: 'motdepasse',
      );
      await tester.tap(find.byKey(const Key('register_submit')));
      await tester.pumpAndSettle();

      expect(repo.registerCalled, isTrue);
      expect(repo.lastInput?.businessName, 'Boutique Kin');
      expect(repo.lastInput?.name, 'Amani');
      expect(repo.lastInput?.phone, '+243 81 234 5678');
    });
  });
}
