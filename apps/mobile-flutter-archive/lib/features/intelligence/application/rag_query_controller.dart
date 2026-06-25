import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/rag_repository.dart';

/// Phase courante du flux de Requete_IA piloté par [RagQueryController].
enum RagQueryPhase {
  /// Aucun appel en cours : écran au repos, prêt à recevoir une question.
  repos,

  /// Capture vocale en cours sur l'appareil (STT), avant soumission (R3.5).
  capture,

  /// Requete_IA soumise au Backend, en attente de la Reponse_IA.
  envoi,

  /// Une Reponse_IA a été reçue et est disponible pour l'affichage.
  reponse,

  /// Une erreur (hors ligne / échec serveur) s'est produite ; [RagQueryState.message]
  /// porte un message français non bloquant.
  erreur,
}

/// État immuable exposé par le [RagQueryController] à la couche `presentation`.
///
/// Volontairement minimal et sans dépendance Flutter : il décrit la [phase] du
/// flux, le [type] de Requete_IA sélectionné (documentaire vs métier), la
/// dernière [reponse] reçue (le cas échéant) et un [message] français destiné à
/// l'affichage (erreur réseau, dictée non comprise…).
class RagQueryState {
  /// Construit un état explicite.
  const RagQueryState({
    this.phase = RagQueryPhase.repos,
    this.type = RagQueryType.document,
    this.reponse,
    this.message,
  });

  /// Phase courante du flux de Requete_IA.
  final RagQueryPhase phase;

  /// Type de Requete_IA ciblé : RAG vectoriel ([RagQueryType.document]) ou RAG
  /// structuré ([RagQueryType.data]).
  final RagQueryType type;

  /// Dernière [ReponseIa] reçue, ou `null` si aucune réponse n'est disponible.
  final ReponseIa? reponse;

  /// Message français non bloquant (erreur, information), ou `null`.
  final String? message;

  /// `true` lorsqu'un appel intelligent est en cours (capture ou envoi).
  bool get isBusy =>
      phase == RagQueryPhase.capture || phase == RagQueryPhase.envoi;

  /// Copie modifiée de l'état. [resetReponse]/[resetMessage] permettent de
  /// remettre explicitement les champs nullables à `null`.
  RagQueryState copyWith({
    RagQueryPhase? phase,
    RagQueryType? type,
    ReponseIa? reponse,
    String? message,
    bool resetReponse = false,
    bool resetMessage = false,
  }) {
    return RagQueryState(
      phase: phase ?? this.phase,
      type: type ?? this.type,
      reponse: resetReponse ? null : (reponse ?? this.reponse),
      message: resetMessage ? null : (message ?? this.message),
    );
  }
}

/// RagQueryController — orchestrateur des écrans de Requete_IA (couche
/// `application`, Riverpod), R3.5.
///
/// Responsabilité unique : piloter le cycle d'une Requete_IA en s'appuyant
/// **exclusivement** sur le [RagRepository] (réutilisé, tâche 7.5) :
///  1. capture d'une question **vocale** sur l'appareil via
///     [RagRepository.captureSpokenQuestion] (STT on-device, R7.2/R7.6) ;
///  2. soumission de la question au Backend via [RagRepository.askDocument]
///     (RAG vectoriel) ou [RagRepository.askData] (RAG structuré) selon le
///     [RagQueryType] sélectionné ;
///  3. exposition de la [ReponseIa] pour l'affichage à l'écran ;
///  4. déclenchement de la **restitution vocale (TTS)** pour les Requete_IA
///     vocales (R3.5) — réalisée par le [RagRepository] lorsque `spoken: true`.
///
/// ## Robustesse (offline-first, dégradation gracieuse)
/// Aucune exception ne remonte en crash : les [RagException] (hors ligne / échec
/// serveur) sont converties en `message` français non bloquant et la `phase`
/// passe à [RagQueryPhase.erreur]. Une capture vocale vide affiche une invite
/// française sans soumettre de requête.
class RagQueryController extends StateNotifier<RagQueryState> {
  /// Construit le contrôleur autour du [RagRepository] réutilisé.
  RagQueryController(this._repository) : super(const RagQueryState());

  final RagRepository _repository;

  /// Message français affiché lorsque la dictée vocale n'a rien produit (R3.5,
  /// dégradation gracieuse).
  static const String emptyCaptureMessage =
      'Je n’ai pas compris la question, réessayez ou saisissez-la.';

  /// Sélectionne le [type] de Requete_IA (documentaire vs métier) appliqué à la
  /// **prochaine** question. Réinitialise le message d'erreur courant.
  void selectType(RagQueryType type) {
    state = state.copyWith(type: type, resetMessage: true);
  }

  /// Pose une Requete_IA **textuelle** (saisie au clavier).
  ///
  /// La question est soumise sans restitution vocale (`spoken: false`) : la
  /// [ReponseIa] est uniquement affichée. Une question vide est ignorée.
  Future<void> submitText(String question) async {
    final text = question.trim();
    if (text.isEmpty) return;
    await _submit(text, spoken: false);
  }

  /// Capture une Requete_IA **vocale** sur l'appareil puis la soumet (R3.5).
  ///
  /// La voix ne quitte jamais l'appareil : seul le texte transcrit est transmis
  /// au Backend (R7.2/R7.6). Si la transcription est vide ou indisponible, un
  /// message français est affiché sans soumettre de requête. Sinon la question
  /// est soumise avec `spoken: true`, ce qui déclenche la restitution vocale
  /// (TTS) de la Reponse_IA en plus de son affichage (R3.5).
  Future<void> askSpoken({String localeId = 'fr-FR'}) async {
    state = state.copyWith(
      phase: RagQueryPhase.capture,
      resetMessage: true,
      resetReponse: true,
    );
    String? transcript;
    try {
      transcript = await _repository.captureSpokenQuestion(localeId: localeId);
    } on RagException catch (e) {
      state = state.copyWith(phase: RagQueryPhase.erreur, message: e.message);
      return;
    }
    final text = transcript?.trim() ?? '';
    if (text.isEmpty) {
      state = state.copyWith(
        phase: RagQueryPhase.erreur,
        message: emptyCaptureMessage,
      );
      return;
    }
    await _submit(text, spoken: true, localeId: localeId);
  }

  /// Réinitialise l'écran (efface réponse et message), au repos.
  void reset() {
    state = state.copyWith(
      phase: RagQueryPhase.repos,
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
      phase: RagQueryPhase.envoi,
      resetMessage: true,
      resetReponse: true,
    );
    try {
      final reponse = switch (state.type) {
        RagQueryType.document => await _repository.askDocument(
            question,
            spoken: spoken,
            localeId: localeId,
          ),
        RagQueryType.data => await _repository.askData(
            question,
            spoken: spoken,
            localeId: localeId,
          ),
      };
      state = state.copyWith(phase: RagQueryPhase.reponse, reponse: reponse);
    } on RagException catch (e) {
      state = state.copyWith(phase: RagQueryPhase.erreur, message: e.message);
    }
  }
}

/// Provider du [RagQueryController] (couche `application`), câblé sur le
/// [ragRepositoryProvider] réutilisé (tâche 7.5). `autoDispose` pour libérer
/// l'état en quittant l'écran de requête IA.
final ragQueryControllerProvider =
    StateNotifierProvider.autoDispose<RagQueryController, RagQueryState>(
  (ref) => RagQueryController(ref.watch(ragRepositoryProvider)),
);
