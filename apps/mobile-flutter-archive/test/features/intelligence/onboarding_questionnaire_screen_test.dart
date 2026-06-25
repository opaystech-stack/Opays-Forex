import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/providers.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/intelligence/application/onboarding_questionnaire_controller.dart';
import 'package:opaysbiz/features/intelligence/presentation/onboarding_questionnaire_screen.dart';

/// Sélecteur de pièces simulé : retourne des chemins/références fixes afin de
/// tester l'ajout facultatif d'un logo et d'un Document_Entreprise (R12.2) sans
/// dépendre d'un sélecteur de fichier réel.
class _FakeAttachmentPicker implements OnboardingAttachmentPicker {
  _FakeAttachmentPicker({this.logo, this.document});

  final String? logo;
  final String? document;

  @override
  Future<String?> pickLogo() async => logo;

  @override
  Future<String?> pickDocument() async => document;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late AppDatabase db;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
  });

  tearDown(() async {
    await db.close();
  });

  /// Construit un conteneur Riverpod isolé câblé sur le Stockage_Local en
  /// mémoire, la Boutique_Active fournie et le sélecteur de pièces simulé.
  ProviderContainer buildContainer({
    String storeId = 'store-1',
    OnboardingAttachmentPicker? picker,
  }) {
    return ProviderContainer(
      overrides: <Override>[
        appDatabaseProvider.overrideWithValue(db),
        activeStoreIdProvider.overrideWithValue(storeId),
        if (picker != null)
          onboardingAttachmentPickerProvider.overrideWithValue(picker),
      ],
    );
  }

  Widget wrap(ProviderContainer container, {VoidCallback? onCompleted}) {
    return UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        home: OnboardingQuestionnaireScreen(onCompleted: onCompleted),
      ),
    );
  }

  /// Agrandit la surface de test pour que l'écran (questionnaire + pièces +
  /// bouton) tienne entièrement, évitant la construction paresseuse du
  /// `ListView` qui laisserait les widgets du bas non rendus.
  Future<void> useTallSurface(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1000, 2400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  testWidgets(
    'affiche les champs du questionnaire à choix multiples (R12.1)',
    (tester) async {
      await useTallSurface(tester);
      final container = buildContainer();
      addTearDown(container.dispose);

      await tester.pumpWidget(wrap(container));

      // Les intitulés des questions par défaut sont affichés.
      expect(find.text('Quel est votre type de commerce ?'), findsOneWidget);
      expect(
        find.text("Combien d'employés travaillent avec vous ?"),
        findsOneWidget,
      );

      // Chaque choix est rendu comme cible sélectionnable (≥ 48 dp).
      expect(
        find.byKey(const Key('onb_choice_business_type_retail')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('onb_choice_employee_count_solo')),
        findsOneWidget,
      );

      // Charte teal appliquée.
      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
      expect(scaffold.appBar, isNotNull);
      final theme = Theme.of(tester.element(find.byType(Scaffold)));
      expect(theme.scaffoldBackgroundColor, DesignTokens.voicePrimary);
    },
  );

  testWidgets(
    'cibles tactiles principales ≥ 48 dp (R17.2)',
    (tester) async {
      await useTallSurface(tester);
      final container = buildContainer();
      addTearDown(container.dispose);

      await tester.pumpWidget(wrap(container));

      final choiceSize = tester.getSize(
        find.byKey(const Key('onb_choice_business_type_retail')),
      );
      expect(
        choiceSize.height,
        greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
      );

      final submitSize = tester.getSize(find.byKey(const Key('onb_submit')));
      expect(
        submitSize.height,
        greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
      );
    },
  );

  testWidgets(
    'complète sans aucune pièce et enregistre le profil (R12.4, R12.5)',
    (tester) async {
      await useTallSurface(tester);
      final container = buildContainer();
      addTearDown(container.dispose);

      var completed = false;
      await tester.pumpWidget(
        wrap(container, onCompleted: () => completed = true),
      );

      // Question obligatoire non répondue ⇒ « Terminer » désactivé.
      final submitBefore = tester.widget<ElevatedButton>(
        find.byKey(const Key('onb_submit')),
      );
      expect(submitBefore.onPressed, isNull);

      // Répond à la question obligatoire (type de commerce).
      await tester.tap(
        find.byKey(const Key('onb_choice_business_type_retail')),
      );
      await tester.pump();

      // « Terminer » est désormais actif sans aucune pièce jointe (R12.4).
      final submitAfter = tester.widget<ElevatedButton>(
        find.byKey(const Key('onb_submit')),
      );
      expect(submitAfter.onPressed, isNotNull);

      await tester.tap(find.byKey(const Key('onb_submit')));
      await tester.pumpAndSettle();

      expect(completed, isTrue);

      // Le profil a bien été persisté dans le Stockage_Local (R12.5).
      final repo = container.read(onboardingProfileRepositoryProvider);
      final saved = await repo.load();
      expect(saved, isNotNull);
      expect(saved!.businessType, 'retail');
      expect(saved.logoPath, isNull);
      expect(saved.documentRefs, isEmpty);
    },
  );

  testWidgets(
    'complète avec logo + document et enregistre les pièces (R12.2, R12.5)',
    (tester) async {
      await useTallSurface(tester);
      final container = buildContainer(
        picker: _FakeAttachmentPicker(
          logo: '/local/logo.png',
          document: '/local/profil.pdf',
        ),
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(wrap(container));

      // Joindre un logo (facultatif, R12.2).
      await tester.tap(find.byKey(const Key('onb_add_logo')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('onb_logo_row')), findsOneWidget);

      // Joindre un Document_Entreprise (facultatif, R12.2).
      await tester.tap(find.byKey(const Key('onb_add_document')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('onb_doc_row_/local/profil.pdf')),
        findsOneWidget,
      );

      // Répondre à la question obligatoire puis valider.
      await tester.tap(
        find.byKey(const Key('onb_choice_business_type_food')),
      );
      await tester.pump();
      await tester.tap(find.byKey(const Key('onb_submit')));
      await tester.pumpAndSettle();

      final repo = container.read(onboardingProfileRepositoryProvider);
      final saved = await repo.load();
      expect(saved, isNotNull);
      expect(saved!.businessType, 'food');
      expect(saved.logoPath, '/local/logo.png');
      expect(saved.documentRefs, contains('/local/profil.pdf'));
    },
  );
}
