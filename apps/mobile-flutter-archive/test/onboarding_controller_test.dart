import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
// La table Drift `CommerceProfile` entrerait en collision avec l'entité domain
// du même nom ; on masque le nom de la table côté import.
import 'package:opaysbiz/core/db/app_database.dart' hide CommerceProfile;
import 'package:opaysbiz/features/onboarding/application/onboarding_controller.dart';
import 'package:opaysbiz/features/onboarding/domain/onboarding_question.dart';
import 'package:opaysbiz/features/profile/data/profile_repository.dart';

/// Tests unitaires de l'`OnboardingController` (R3.1, R3.2, R3.4, R3.5, R3.6).
///
/// Utilise une base Drift en mémoire comme Stockage_Local (aucun réseau).
void main() {
  late AppDatabase db;
  late ProfileRepository repo;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = ProfileRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  OnboardingController build() => OnboardingController(repo);

  group("Blocage de la progression tant que le questionnaire n'est pas affiché "
      '(R3.6)', () {
    test('état initial : non prêt, progression bloquée', () {
      final c = build();
      expect(c.state.status, OnboardingStatus.notReady);
      expect(c.state.isReady, isFalse);
      expect(c.state.canGoPrevious, isFalse);
      c.dispose();
    });

    test('aucune action ne progresse avant affichage du questionnaire', () {
      final c = build()
        ..selectAnswer('retail')
        ..goNext()
        ..goPrevious();

      expect(c.state.status, OnboardingStatus.notReady);
      expect(c.state.answers, isEmpty);
      expect(c.state.currentIndex, 0);
      c.dispose();
    });

    test("submit refusé tant que le questionnaire n'est pas affiché", () async {
      final c = build();
      final result = await c.submit();
      expect(result, isNull);
      expect(c.state.status, OnboardingStatus.notReady);
      expect(await repo.load(), isNull);
      c.dispose();
    });

    test('markQuestionnaireReady débloque la progression (R3.6)', () {
      final c = build()..markQuestionnaireReady();
      expect(c.state.status, OnboardingStatus.answering);
      expect(c.state.isReady, isTrue);
      expect(c.state.currentQuestion!.field, OnboardingField.businessType);
      c.dispose();
    });

    test('markQuestionnaireUnavailable rebloque la progression (R3.6)', () {
      final c = build()
        ..markQuestionnaireReady()
        ..markQuestionnaireUnavailable();
      expect(c.state.status, OnboardingStatus.notReady);
      expect(c.state.isReady, isFalse);
      c.dispose();
    });

    test('questionnaire vide : reste bloqué', () {
      final c = OnboardingController(repo, questions: const [])
        ..markQuestionnaireReady();
      expect(c.state.status, OnboardingStatus.notReady);
      c.dispose();
    });
  });

  group('Séquencement des questions à choix multiples (R3.1)', () {
    test("au moins type de commerce + nombre d'employés", () {
      final c = build();
      final fields = c.state.questions.map((q) => q.field).toSet();
      expect(fields, contains(OnboardingField.businessType));
      expect(fields, contains(OnboardingField.employeeCountBand));
      for (final q in c.state.questions) {
        expect(q.options, isNotEmpty);
      }
      c.dispose();
    });

    test("avance d'une question à la suivante après réponse", () {
      final c = build()..markQuestionnaireReady();

      expect(c.state.isFirstQuestion, isTrue);
      c
        ..selectAnswer('retail')
        ..goNext();

      expect(c.state.currentIndex, 1);
      expect(c.state.currentQuestion!.field, OnboardingField.employeeCountBand);
      expect(c.state.isLastQuestion, isTrue);
      c.dispose();
    });

    test("question obligatoire sans réponse bloque l'avancée (message FR)", () {
      final c = build()
        ..markQuestionnaireReady()
        ..goNext(); // business_type est obligatoire et sans réponse

      expect(c.state.currentIndex, 0);
      expect(c.state.validationMessage, isNotNull);
      expect(c.state.validationMessage, contains('réponse'));
      c.dispose();
    });
  });

  group('Retour à la question précédente (R3.5)', () {
    test('goPrevious revient à la question précédente', () {
      final c = build()
        ..markQuestionnaireReady()
        ..selectAnswer('food')
        ..goNext();
      expect(c.state.currentIndex, 1);

      c.goPrevious();

      expect(c.state.currentIndex, 0);
      // La réponse précédente est conservée.
      expect(c.state.answers['business_type'], 'food');
      c.dispose();
    });

    test('goPrevious sans effet sur la première question', () {
      final c = build()
        ..markQuestionnaireReady()
        ..goPrevious();
      expect(c.state.currentIndex, 0);
      c.dispose();
    });
  });

  group('Validation et enregistrement du Profil_Commerce (R3.2)', () {
    test('submit enregistre le profil dans le Stockage_Local', () async {
      final c = build()
        ..markQuestionnaireReady()
        ..selectAnswer('food')
        ..goNext()
        ..selectAnswer('small');

      final profile = await c.submit();

      expect(profile, isNotNull);
      expect(c.state.status, OnboardingStatus.completed);
      final loaded = await repo.load();
      expect(loaded, isNotNull);
      expect(loaded!.businessType, 'food');
      expect(loaded.employeeCountBand, 'small');
      c.dispose();
    });
  });

  group('Valeurs par défaut documentées pour questions ignorées (R3.4)', () {
    test('question facultative ignorée → valeur par défaut appliquée', () async {
      final c = build()
        ..markQuestionnaireReady()
        ..selectAnswer('retail')
        ..goNext()
        // On ignore explicitement la question facultative (employés).
        ..skipCurrentQuestion();

      final profile = await c.submit();

      expect(profile, isNotNull);
      expect(profile!.businessType, 'retail');
      expect(profile.employeeCountBand, ProfileDefaults.employeeCountBand);
      c.dispose();
    });

    test('skip sans effet sur une question obligatoire', () {
      final c = build()
        ..markQuestionnaireReady()
        ..selectAnswer('retail')
        ..skipCurrentQuestion(); // business_type est obligatoire → ignoré

      expect(c.state.answers['business_type'], 'retail');
      c.dispose();
    });

    test('submit bloqué si une question obligatoire reste sans réponse',
        () async {
      final c = build()..markQuestionnaireReady();
      // Aucune réponse à la question obligatoire : submit doit refuser.
      final result = await c.submit();

      expect(result, isNull);
      expect(c.state.status, OnboardingStatus.answering);
      expect(c.state.validationMessage, isNotNull);
      c.dispose();
    });
  });
}
