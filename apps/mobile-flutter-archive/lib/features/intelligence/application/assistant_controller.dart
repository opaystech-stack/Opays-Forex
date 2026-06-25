import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/rag_repository.dart';

/// Phase courante du flux de l'assistant unifié piloté par [AssistantController].
enum AssistantPhase {
  /// Aucun appel en cours : `Barre_Recherche_Unique` au repos.
  repos,

  /// Capture vocale en cours sur l'appareil (STT), avant soumission (R11.1).
  capture,

  /// Requete_IA soumise au Backend (`POST /ai/ask`), en attente de la Reponse_IA.
  envoi,

  /// Une Reponse_IA a été reçue et est disponible pour l'affichage (R12.3).
  reponse,

  /// Une erreur (hors ligne / échec serveur) s'est produite ; [AssistantState.message]
  /// porte un message français non bloquant.
  erreur,
}

/// État immuable exposé par le [AssistantController] à la couche `presentation`.
///
/// Volontairement minimal et **sans notion de source** documentaire (R11.2) : il
/// décrit la [phase] du flux, la dernière [reponse] reçue (le cas échéant) et un
/// [message] français destiné à l'affichage (erreur réseau, dictée non comprise…).
class AssistantState {
  /// Construit un état explicite.
  const AssistantState({
    this.phase = AssistantPhase.repos,
    this.reponse,
    this.message,
  });

  /// Phase courante du flux de Requete_IA.
  final AssistantPhase phase;

  /// Dernière [ReponseIa] reçue, ou `null` si aucune réponse n'est disponible.
  final ReponseIa? reponse;

  /// Message français non bloquant (erreur, information), ou `null`.
  final String? message;

  /// `true` lorsqu'un appel intelligent est en cours (capture ou envoi).
  bool get isBusy =>
      phase == AssistantPhase.capture || phase == AssistantPhase.envoi;

  /// Copie modifiée de l'état. [resetReponse]/[resetMessage] permettent de
  /// remettre explicitement les champs nullables à `null`.
  AssistantState copyWith({
    AssistantPhase? phase,
    ReponseIa? reponse,
    String? message,
    bool resetReponse = false,
    bool resetMessage = false,
  }) {
    return AssistantState(
      phase: phase ?? this.phase,
      reponse: resetReponse ? null : (reponse ?? this.reponse),
      message: resetMessage ? null : (message ?? this.message),
    );
  }
}

/// AssistantController — orchestrateur de la `Barre_Recherche_Unique` (couche
/// `application`, Riverpod), R11.
///
/// Responsabilité unique : piloter le cycle d'une Requete_IA **unifiée** en
/// s'appuyant **exclusivement** sur le [RagRepository.askAssistant]
/// (`POST /ai/ask`), **sans aucun sélecteur de source** (R11.2, R11.3) :
///  1. capture d'une question **vocale** sur l'appareil via
///     [RagRepository.captureSpokenQuestion] (STT on-device) ;
///  2. soumission de la question au Backend via [RagRepository.askAssistant]
///     (le `Routeur_Semantique` décide seul de la source, R12.1) ;
///  3. exposition de la [ReponseIa] pour l'affichage à l'écran (R12.3) ;
///  4. déclenchement de la **restitution vocale (TTS)** pour les Requete_IA
///     vocales (réalisée par le [RagRepository] lorsque `spoken: true`).
///
/// ## Robustesse (offline-first, dégradation gracieuse)
/// Aucune exception ne remonte en crash : les [RagException] (hors ligne / échec
/// serveur) sont converties en `message` français non bloquant et la `phase`
/// passe à [AssistantPhase.erreur]. Une capture vocale vide affiche une invite
/// française sans soumettre de requête.
class AssistantController extends StateNotifier<AssistantState> {
  /// Construit le contrôleur autour du [RagRepository] réutilisé.
  AssistantController(this._repository) : super(const AssistantState());

  final RagRepository _repository;

  /// Message français affiché lorsque la dictée vocale n'a rien produit
  /// (dégradation gracieuse).
  static const String emptyCaptureMessage =
      'Je n’ai pas compris la question, réessayez ou saisissez-la.';

  /// Pose une Requete_IA **textuelle** (saisie au clavier dans la barre unique).
  ///
  /// La question est soumise sans restitution vocale (`spoken: false`) : la
  /// [ReponseIa] est uniquement affichée. Une question vide est ignorée.
  Future<void> submitText(String question) async {
    final text = question.trim();
    if (text.isEmpty) return;
    await _submit(text, spoken: false);
  }

  /// Capture une Requete_IA **vocale** sur l'appareil puis la soumet (R11.1).
  ///
  /// La voix ne quitte jamais l'appareil : seul le texte transcrit est transmis
  /// au Backend. Si la transcription est vide ou indisponible, un message
  /// français est affiché sans soumettre de requête. Sinon la question est
  /// soumise avec `spoken: true`, ce qui déclenche la restitution vocale (TTS)
  /// de la Reponse_IA en plus de son affichage.
  Future<void> askSpoken({String localeId = 'fr-FR'}) async {
    state = state.copyWith(
      phase: AssistantPhase.capture,
      resetMessage: true,
      resetReponse: true,
    );
    String? transcript;
    try {
      transcript = await _repository.captureSpokenQuestion(localeId: localeId);
    } on RagException catch (e) {
      state = state.copyWith(phase: AssistantPhase.erreur, message: e.message);
      return;
    }
    final text = transcript?.trim() ?? '';
    if (text.isEmpty) {
      state = state.copyWith(
        phase: AssistantPhase.erreur,
        message: emptyCaptureMessage,
      );
      return;
    }
    await _submit(text, spoken: true, localeId: localeId);
  }

  /// Réinitialise la barre (efface réponse et message), au repos.
  void reset() {
    state = state.copyWith(
      phase: AssistantPhase.repos,
      resetReponse: true,
      resetMessage: true,
    );
  }

  Future<void> _submit(
    String question, {
    required bool spoken,
    String localeId = 'fr-FR',
  }) async {
    state = state.copyWith(
      phase: AssistantPhase.envoi,
      resetMessage: true,
      resetReponse: true,
    );
    try {
      final reponse = await _repository.askAssistant(
        question,
        spoken: spoken,
        localeId: localeId,
      );
      state = state.copyWith(phase: AssistantPhase.reponse, reponse: reponse);
    } on RagException catch (e) {
      state = state.copyWith(phase: AssistantPhase.erreur, message: e.message);
    }
  }
}

/// Provider du [AssistantController] (couche `application`), câblé sur le
/// [ragRepositoryProvider] réutilisé. `autoDispose` pour libérer l'état en
/// quittant l'assistant.
final assistantControllerProvider =
    StateNotifierProvider.autoDispose<AssistantController, AssistantState>(
  (ref) => AssistantController(ref.watch(ragRepositoryProvider)),
);
