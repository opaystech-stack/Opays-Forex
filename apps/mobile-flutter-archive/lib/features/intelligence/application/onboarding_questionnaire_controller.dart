import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../../onboarding/domain/onboarding_question.dart';
import '../data/onboarding_profile_repository.dart';
import '../domain/onboarding_profile.dart';

/// Étape de soumission du questionnaire d'onboarding documentaire (R12).
///
/// - [editing] : le Commercant remplit le questionnaire (état initial) ;
/// - [submitting] : l'enregistrement local + File_Sync est en cours ;
/// - [completed] : le profil a été enregistré dans le Stockage_Local (R12.5) ;
/// - [error] : l'enregistrement a échoué (le questionnaire reste éditable).
enum OnboardingSubmitStatus {
  /// Saisie en cours (état initial).
  editing,

  /// Enregistrement local + File_Sync en cours.
  submitting,

  /// Profil enregistré avec succès dans le Stockage_Local.
  completed,

  /// Échec de l'enregistrement (le questionnaire reste éditable).
  error,
}

/// OnboardingAttachmentPicker — abstraction de sélection des pièces facultatives
/// du questionnaire d'onboarding (logo + `Document_Entreprise`, R12.2).
///
/// La couche `application` reste **découplée** de tout sélecteur de fichier
/// concret (`file_picker`, `image_picker`...) : la sélection est branchée plus
/// haut (couche UI/plateforme) ou simulée dans les tests. Une implémentation qui
/// retourne `null` signifie « aucune pièce sélectionnée » : la complétion du
/// questionnaire reste pleinement possible sans pièce (R12.4).
abstract class OnboardingAttachmentPicker {
  /// Sélectionne un logo et retourne son chemin local, ou `null` si annulé.
  Future<String?> pickLogo();

  /// Sélectionne un `Document_Entreprise` et retourne sa référence locale, ou
  /// `null` si annulé.
  Future<String?> pickDocument();
}

/// Sélecteur de pièces **no-op** : ne sélectionne jamais rien (`null`).
///
/// Implémentation par défaut tant qu'aucun sélecteur de fichier de plateforme
/// n'est câblé (le wiring concret relève de l'intégration, tâche 11.1). Elle
/// garantit que le questionnaire reste fonctionnel et que la complétion sans
/// pièce est toujours possible (R12.4).
class NullOnboardingAttachmentPicker implements OnboardingAttachmentPicker {
  /// Construit un sélecteur no-op (constant).
  const NullOnboardingAttachmentPicker();

  @override
  Future<String?> pickLogo() async => null;

  @override
  Future<String?> pickDocument() async => null;
}

/// État immuable du questionnaire d'onboarding documentaire (R12).
///
/// Agrège les réponses aux questions à choix multiples ([answers], R12.1), les
/// pièces facultatives jointes (logo [logoPath] + références de documents
/// [documentRefs], R12.2), l'étape de soumission [status] et le profil
/// éventuellement enregistré [profile] (R12.5).
class OnboardingQuestionnaireState {
  /// Construit un état explicite du questionnaire.
  const OnboardingQuestionnaireState({
    required this.questions,
    this.answers = const <String, String>{},
    this.logoPath,
    this.documentRefs = const <String>[],
    this.status = OnboardingSubmitStatus.editing,
    this.profile,
    this.errorMessage,
  });

  /// État initial : questionnaire affiché, aucune réponse ni pièce.
  factory OnboardingQuestionnaireState.initial(
    List<OnboardingQuestion> questions,
  ) =>
      OnboardingQuestionnaireState(questions: questions);

  /// Questions à choix multiples séquencées (R12.1). Toujours non vide.
  final List<OnboardingQuestion> questions;

  /// Réponses du questionnaire : `question.id` → valeur du choix sélectionné.
  final Map<String, String> answers;

  /// Chemin local du logo joint, `null` si aucun (R12.2, R12.4).
  final String? logoPath;

  /// Références des `Document_Entreprise` joints (R12.2). Peut être vide (R12.4).
  final List<String> documentRefs;

  /// Étape de soumission courante.
  final OnboardingSubmitStatus status;

  /// Profil enregistré dans le Stockage_Local après une soumission réussie.
  final OnboardingProfile? profile;

  /// Message d'erreur en français lorsque [status] vaut
  /// [OnboardingSubmitStatus.error], sinon `null`.
  final String? errorMessage;

  /// `true` si une soumission est en cours (désactive les actions).
  bool get isSubmitting => status == OnboardingSubmitStatus.submitting;

  /// `true` si le profil a été enregistré avec succès.
  bool get isCompleted => status == OnboardingSubmitStatus.completed;

  /// Retourne la réponse sélectionnée pour la question [questionId], ou `null`.
  String? answerFor(String questionId) => answers[questionId];

  /// `true` si un logo est joint.
  bool get hasLogo => logoPath != null && logoPath!.isNotEmpty;

  /// `true` si au moins un `Document_Entreprise` est joint.
  bool get hasDocuments => documentRefs.isNotEmpty;

  /// `true` si toutes les questions **obligatoires** ont une réponse.
  ///
  /// Les questions facultatives ([OnboardingQuestion.optional]) ne bloquent
  /// jamais la complétion ; les pièces (logo/documents) ne sont jamais requises
  /// (R12.4). La soumission est autorisée dès que les questions obligatoires
  /// sont renseignées et qu'aucune soumission n'est déjà en cours.
  bool get canSubmit {
    if (isSubmitting) return false;
    for (final q in questions) {
      if (q.optional) continue;
      final value = answers[q.id];
      if (value == null || value.isEmpty) return false;
    }
    return true;
  }

  /// Copie immuable de l'état.
  OnboardingQuestionnaireState copyWith({
    List<OnboardingQuestion>? questions,
    Map<String, String>? answers,
    String? logoPath,
    bool clearLogo = false,
    List<String>? documentRefs,
    OnboardingSubmitStatus? status,
    OnboardingProfile? profile,
    String? errorMessage,
    bool clearError = false,
  }) {
    return OnboardingQuestionnaireState(
      questions: questions ?? this.questions,
      answers: answers ?? this.answers,
      logoPath: clearLogo ? null : (logoPath ?? this.logoPath),
      documentRefs: documentRefs ?? this.documentRefs,
      status: status ?? this.status,
      profile: profile ?? this.profile,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

/// Message français signalant qu'une question obligatoire reste sans réponse.
const String kOnboardingIncompleteMessage =
    'Veuillez répondre aux questions obligatoires avant de terminer.';

/// Message français d'échec d'enregistrement local du questionnaire.
const String kOnboardingSaveFailureMessage =
    "L'enregistrement a échoué. Veuillez réessayer.";

/// OnboardingQuestionnaireController — pilote le questionnaire d'onboarding
/// documentaire au premier enregistrement (R12.1, R12.2, R12.4, R12.5).
///
/// ## Responsabilités
/// - Exposer les questions à choix multiples et collecter les réponses (R12.1).
/// - Permettre l'ajout **facultatif** d'un logo et de `Document_Entreprise`
///   (R12.2), tout en autorisant la complétion **sans aucune pièce** (R12.4).
/// - À la validation, construire un [OnboardingProfile] et déléguer la
///   persistance offline-first à [OnboardingProfileRepository.save], qui écrit
///   dans le Stockage_Local, enfile la File_Sync et transmet les documents
///   joints au RAG en meilleur effort (R12.3, R12.5).
///
/// ## Offline-first
/// Le contrôleur ne réalise aucun appel réseau : il délègue au repository, dont
/// l'écriture locale + File_Sync est atomique et ne dépend jamais du réseau. La
/// transmission RAG est strictement best-effort côté repository et n'altère
/// jamais le résultat de la soumission.
class OnboardingQuestionnaireController
    extends StateNotifier<OnboardingQuestionnaireState> {
  /// Construit le contrôleur autour de ses dépendances injectables.
  ///
  /// [storeId] est la Boutique_Active à laquelle rattacher les documents joints
  /// transmis au RAG (R1.2) ; [questions] sont les questions à choix multiples
  /// (par défaut [kDefaultOnboardingQuestions], réutilisées de l'onboarding de
  /// la suite commerçant — jamais redéfinies ici).
  OnboardingQuestionnaireController(
    this._repository, {
    required String storeId,
    OnboardingAttachmentPicker picker = const NullOnboardingAttachmentPicker(),
    List<OnboardingQuestion> questions = kDefaultOnboardingQuestions,
  })  : _storeId = storeId,
        _picker = picker,
        super(OnboardingQuestionnaireState.initial(questions));

  final OnboardingProfileRepository _repository;
  final OnboardingAttachmentPicker _picker;
  final String _storeId;

  /// Enregistre la réponse [value] pour la question [questionId] (R12.1).
  void selectAnswer(String questionId, String value) {
    final next = Map<String, String>.from(state.answers)
      ..[questionId] = value;
    state = state.copyWith(
      answers: next,
      status: OnboardingSubmitStatus.editing,
      clearError: true,
    );
  }

  /// Sélectionne un logo via le [OnboardingAttachmentPicker] et le joint au
  /// questionnaire (R12.2). Sans sélection, l'état reste inchangé (R12.4).
  Future<void> pickAndAttachLogo() async {
    final path = await _picker.pickLogo();
    if (path == null || path.isEmpty) return;
    state = state.copyWith(
      logoPath: path,
      status: OnboardingSubmitStatus.editing,
      clearError: true,
    );
  }

  /// Retire le logo joint, le cas échéant (R12.4).
  void removeLogo() {
    if (!state.hasLogo) return;
    state = state.copyWith(
      clearLogo: true,
      status: OnboardingSubmitStatus.editing,
      clearError: true,
    );
  }

  /// Sélectionne un `Document_Entreprise` via le picker et l'ajoute aux pièces
  /// jointes (R12.2). Les références vides ou en double sont ignorées.
  Future<void> pickAndAttachDocument() async {
    final ref = await _picker.pickDocument();
    if (ref == null || ref.isEmpty || state.documentRefs.contains(ref)) return;
    state = state.copyWith(
      documentRefs: <String>[...state.documentRefs, ref],
      status: OnboardingSubmitStatus.editing,
      clearError: true,
    );
  }

  /// Retire le `Document_Entreprise` [ref] des pièces jointes (R12.4).
  void removeDocument(String ref) {
    if (!state.documentRefs.contains(ref)) return;
    final next = state.documentRefs.where((r) => r != ref).toList();
    state = state.copyWith(
      documentRefs: next,
      status: OnboardingSubmitStatus.editing,
      clearError: true,
    );
  }

  /// Valide le questionnaire : construit le [OnboardingProfile] et délègue la
  /// persistance offline-first au repository (R12.5).
  ///
  /// La complétion est possible **sans logo ni document** (R12.4). Si une
  /// question obligatoire reste sans réponse, la soumission est refusée avec un
  /// message français et l'état repasse en [OnboardingSubmitStatus.error].
  Future<void> submit() async {
    if (!state.canSubmit) {
      state = state.copyWith(
        status: OnboardingSubmitStatus.error,
        errorMessage: kOnboardingIncompleteMessage,
      );
      return;
    }

    state = state.copyWith(
      status: OnboardingSubmitStatus.submitting,
      clearError: true,
    );

    try {
      final profile = OnboardingProfile(
        id: '',
        businessType: _answerForField(OnboardingField.businessType) ?? '',
        employeeCountBand: _answerForField(OnboardingField.employeeCountBand) ??
            '',
        prefs: Map<String, String>.from(state.answers),
        logoPath: state.logoPath,
        documentRefs: state.documentRefs,
        updatedAt: DateTime.now().toUtc(),
      );
      final saved = await _repository.save(profile, storeId: _storeId);
      state = state.copyWith(
        status: OnboardingSubmitStatus.completed,
        profile: saved,
        clearError: true,
      );
    } catch (_) {
      state = state.copyWith(
        status: OnboardingSubmitStatus.error,
        errorMessage: kOnboardingSaveFailureMessage,
      );
    }
  }

  /// Retourne la réponse associée au premier question portant [field].
  String? _answerForField(OnboardingField field) {
    for (final q in state.questions) {
      if (q.field == field) {
        final value = state.answers[q.id];
        if (value != null && value.isNotEmpty) return value;
      }
    }
    return null;
  }
}

/// Sélecteur de pièces facultatives du questionnaire d'onboarding.
///
/// Surchargé par les tests (pour simuler une sélection) ou par l'intégration
/// plateforme (tâche 11.1) ; par défaut, ne sélectionne rien (R12.4).
final onboardingAttachmentPickerProvider =
    Provider<OnboardingAttachmentPicker>(
  (ref) => const NullOnboardingAttachmentPicker(),
);

/// Repository offline-first du profil d'onboarding documentaire (tâche 7.10).
///
/// Réutilise le Stockage_Local ([appDatabaseProvider]). L'`uploader` RAG est
/// laissé `null` : l'enregistrement local + File_Sync reste pleinement
/// fonctionnel hors ligne, et les documents joints demeurent référencés
/// localement pour une transmission ultérieure (offline-first, R12.5).
final onboardingProfileRepositoryProvider =
    Provider<OnboardingProfileRepository>(
  (ref) => OnboardingProfileRepository(ref.watch(appDatabaseProvider)),
);

/// Provider du [OnboardingQuestionnaireController], câblé sur le repository
/// d'onboarding, la Boutique_Active ([activeStoreIdProvider]) et le sélecteur de
/// pièces. `autoDispose` : l'état est réinitialisé entre deux passages.
final onboardingQuestionnaireControllerProvider = StateNotifierProvider
    .autoDispose<OnboardingQuestionnaireController,
        OnboardingQuestionnaireState>(
  (ref) => OnboardingQuestionnaireController(
    ref.watch(onboardingProfileRepositoryProvider),
    storeId: ref.watch(activeStoreIdProvider),
    picker: ref.watch(onboardingAttachmentPickerProvider),
  ),
);
