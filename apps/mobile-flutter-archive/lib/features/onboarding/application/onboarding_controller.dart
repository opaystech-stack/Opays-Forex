import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../domain/entities/commerce_profile.dart';
import '../../profile/data/profile_repository.dart';
import '../domain/onboarding_question.dart';

/// Étape courante du parcours d'Onboarding.
///
/// - [notReady] : le Questionnaire_Personnalisation n'a pas encore pu s'afficher
///   correctement ; toute progression est bloquée (R3.6).
/// - [answering] : le questionnaire est affiché, le Commercant répond aux
///   questions (navigation avant/arrière autorisée).
/// - [completed] : le questionnaire est validé et le Profil_Commerce a été
///   enregistré dans le Stockage_Local (R3.2).
enum OnboardingStatus { notReady, answering, completed }

/// État immuable du Questionnaire_Personnalisation.
class OnboardingState {
  const OnboardingState({
    required this.status,
    required this.questions,
    required this.currentIndex,
    required this.answers,
    this.validationMessage,
    this.profile,
  });

  /// État initial : questionnaire pas encore affiché, progression bloquée (R3.6).
  factory OnboardingState.initial(List<OnboardingQuestion> questions) {
    return OnboardingState(
      status: OnboardingStatus.notReady,
      questions: questions,
      currentIndex: 0,
      answers: const <String, String>{},
    );
  }

  final OnboardingStatus status;

  /// Questions séquencées (R3.1). Toujours non vide en pratique.
  final List<OnboardingQuestion> questions;

  /// Index de la question affichée.
  final int currentIndex;

  /// Réponses saisies : identifiant de question → valeur choisie.
  final Map<String, String> answers;

  /// Message de validation en français (ex. réponse obligatoire manquante).
  final String? validationMessage;

  /// Profil_Commerce enregistré une fois le questionnaire validé (R3.2).
  final CommerceProfile? profile;

  /// Vrai si le questionnaire est affiché et prêt à recevoir des réponses.
  bool get isReady => status == OnboardingStatus.answering;

  /// Question actuellement affichée, ou `null` si aucune (liste vide).
  OnboardingQuestion? get currentQuestion =>
      questions.isEmpty ? null : questions[currentIndex];

  /// Réponse de la question courante, ou `null` si ignorée.
  String? get currentAnswer {
    final q = currentQuestion;
    if (q == null) return null;
    return answers[q.id];
  }

  /// Vrai s'il s'agit de la première question (pas de retour possible).
  bool get isFirstQuestion => currentIndex <= 0;

  /// Vrai s'il s'agit de la dernière question (validation possible).
  bool get isLastQuestion => currentIndex >= questions.length - 1;

  /// Vrai si le Commercant peut revenir à la question précédente (R3.5).
  bool get canGoPrevious => isReady && !isFirstQuestion;

  OnboardingState copyWith({
    OnboardingStatus? status,
    List<OnboardingQuestion>? questions,
    int? currentIndex,
    Map<String, String>? answers,
    String? validationMessage,
    CommerceProfile? profile,
    bool clearValidationMessage = false,
    bool clearProfile = false,
  }) {
    return OnboardingState(
      status: status ?? this.status,
      questions: questions ?? this.questions,
      currentIndex: currentIndex ?? this.currentIndex,
      answers: answers ?? this.answers,
      validationMessage: clearValidationMessage
          ? null
          : (validationMessage ?? this.validationMessage),
      profile: clearProfile ? null : (profile ?? this.profile),
    );
  }
}

/// Repository de persistance du Profil_Commerce (réutilise la couche `data`).
final profileRepositoryProvider = Provider<ProfileRepository>(
  (ref) => ProfileRepository(ref.watch(appDatabaseProvider)),
);

/// Contrôleur du Questionnaire_Personnalisation de l'Onboarding.
final onboardingControllerProvider =
    StateNotifierProvider<OnboardingController, OnboardingState>((ref) {
  return OnboardingController(ref.watch(profileRepositoryProvider));
});

/// OnboardingController — séquence le Questionnaire_Personnalisation (R3.1, R3.5, R3.6).
///
/// ## Responsabilités
/// - Séquencer les questions à choix multiples (type de commerce + nombre
///   d'employés) et exposer la question courante (R3.1).
/// - Autoriser le retour à la question précédente avant validation (R3.5).
/// - Bloquer toute progression tant que le questionnaire n'est pas affiché
///   correctement (R3.6) : l'état démarre en [OnboardingStatus.notReady] et
///   aucune navigation/validation n'est possible avant [markQuestionnaireReady].
/// - À la validation, construire un `CommerceProfile` complet en appliquant les
///   valeurs par défaut documentées aux questions ignorées (R3.4), puis le
///   persister via [ProfileRepository] dans le Stockage_Local (R3.2).
///
/// ## Offline-first
/// Aucune dépendance réseau : la validation écrit uniquement en local
/// (le Stockage_Local est la source de vérité, R17.1).
class OnboardingController extends StateNotifier<OnboardingState> {
  OnboardingController(
    this._profileRepository, {
    List<OnboardingQuestion> questions = kDefaultOnboardingQuestions,
  }) : super(OnboardingState.initial(questions));

  final ProfileRepository _profileRepository;

  /// Signale que le Questionnaire_Personnalisation s'est affiché correctement,
  /// débloquant la progression (R3.6). Idempotent.
  void markQuestionnaireReady() {
    if (state.status != OnboardingStatus.notReady) return;
    if (state.questions.isEmpty) return; // rien à afficher : reste bloqué.
    state = state.copyWith(
      status: OnboardingStatus.answering,
      currentIndex: 0,
      clearValidationMessage: true,
    );
  }

  /// Signale que le questionnaire ne peut pas s'afficher : la progression reste
  /// bloquée tant qu'il n'est pas affiché correctement (R3.6).
  void markQuestionnaireUnavailable() {
    state = state.copyWith(
      status: OnboardingStatus.notReady,
      currentIndex: 0,
      clearValidationMessage: true,
    );
  }

  /// Enregistre la réponse [value] pour la question courante.
  ///
  /// Sans effet tant que le questionnaire n'est pas affiché (R3.6).
  void selectAnswer(String value) {
    if (!state.isReady) return;
    final q = state.currentQuestion;
    if (q == null) return;
    final answers = Map<String, String>.from(state.answers)..[q.id] = value;
    state = state.copyWith(answers: answers, clearValidationMessage: true);
  }

  /// Ignore la question courante (uniquement si elle est facultative, R3.4).
  ///
  /// La valeur par défaut documentée sera appliquée à la validation.
  void skipCurrentQuestion() {
    if (!state.isReady) return;
    final q = state.currentQuestion;
    if (q == null || !q.optional) return;
    final answers = Map<String, String>.from(state.answers)..remove(q.id);
    state = state.copyWith(answers: answers, clearValidationMessage: true);
  }

  /// Passe à la question suivante.
  ///
  /// Bloqué si le questionnaire n'est pas affiché (R3.6) ou si la question
  /// courante est obligatoire et sans réponse (message français affiché).
  void goNext() {
    if (!state.isReady) return;
    final q = state.currentQuestion;
    if (q == null) return;
    if (!q.optional && (state.answers[q.id] == null)) {
      state = state.copyWith(
        validationMessage: 'Veuillez choisir une réponse pour continuer.',
      );
      return;
    }
    if (state.isLastQuestion) return; // dernière question : utiliser submit().
    state = state.copyWith(
      currentIndex: state.currentIndex + 1,
      clearValidationMessage: true,
    );
  }

  /// Revient à la question précédente avant validation (R3.5).
  void goPrevious() {
    if (!state.canGoPrevious) return;
    state = state.copyWith(
      currentIndex: state.currentIndex - 1,
      clearValidationMessage: true,
    );
  }

  /// Valide le questionnaire : construit le Profil_Commerce (avec valeurs par
  /// défaut documentées pour les questions ignorées, R3.4) et l'enregistre dans
  /// le Stockage_Local (R3.2).
  ///
  /// Bloqué tant que le questionnaire n'est pas affiché (R3.6) ou si une
  /// question obligatoire reste sans réponse. Retourne le profil enregistré, ou
  /// `null` si la validation est refusée.
  Future<CommerceProfile?> submit() async {
    if (!state.isReady) return null;

    // Toutes les questions obligatoires doivent avoir une réponse.
    for (final q in state.questions) {
      if (!q.optional && state.answers[q.id] == null) {
        final index = state.questions.indexOf(q);
        state = state.copyWith(
          currentIndex: index,
          validationMessage: 'Veuillez choisir une réponse pour continuer.',
        );
        return null;
      }
    }

    final profile = _profileRepository.buildWithDefaults(
      businessType: _answerFor(OnboardingField.businessType),
      employeeCountBand: _answerFor(OnboardingField.employeeCountBand),
      prefs: Map<String, String>.from(state.answers),
    );

    await _profileRepository.save(profile);

    state = state.copyWith(
      status: OnboardingStatus.completed,
      profile: profile,
      clearValidationMessage: true,
    );
    return profile;
  }

  /// Retourne la réponse associée au premier champ [field], ou `null` si ignoré.
  String? _answerFor(OnboardingField field) {
    for (final q in state.questions) {
      if (q.field == field) {
        final answer = state.answers[q.id];
        if (answer != null) return answer;
      }
    }
    return null;
  }
}
