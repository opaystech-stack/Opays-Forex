import 'package:freezed_annotation/freezed_annotation.dart';

import '../domain/sale_draft.dart';

part 'voice_first_state.freezed.dart';

/// CapturePhase — phase courante du flux de capture voice-first.
///
/// Progression nominale : [repos] → [ecoute] → [traitement] → [confirmation].
/// [indisponible] signale une dégradation gracieuse (p. ex. reconnaissance
/// vocale absente de l'appareil) sans bloquer l'accès aux autres fonctions.
enum CapturePhase {
  /// Au repos : prêt à démarrer une capture (Ecran_Accueil).
  repos,

  /// Écoute active : le micro capte la voix sur l'appareil (R1.6, R3.1).
  ecoute,

  /// Traitement : transcription finalisée, construction du Brouillon_Vente.
  traitement,

  /// Confirmation : la Popup_Confirmation est affichée (R4.1).
  confirmation,

  /// Indisponible : la reconnaissance vocale n'est pas utilisable (R2.5).
  indisponible,
}

/// VoiceFirstState — état **immuable** (Freezed) de l'expérience voice-first
/// de cette spec (`mobile-voice-first-ui`).
///
/// > Coexistence : distinct de `VoiceSaleState` (suite marchand / POS, défini
/// > dans `voice_sale_controller.dart`). Ce type-ci modélise l'état de capture
/// > vocale **mono-ligne** piloté par le `VoiceFirstController` et réutilise le
/// > [SaleDraft] (`DraftField`) de `domain/sale_draft.dart`.
///
/// Vit en mémoire uniquement : aucun champ n'est persisté (R3.7). Les messages
/// destinés au commerçant sont toujours en français ; aucune valeur de token
/// n'y figure jamais (R9.3).
@freezed
class VoiceFirstState with _$VoiceFirstState {
  const factory VoiceFirstState({
    /// Phase courante du flux de capture (défaut : au repos).
    @Default(CapturePhase.repos) CapturePhase phase,

    /// Texte partiel transcrit en temps réel pendant l'écoute (R3.1).
    @Default('') String partialTranscript,

    /// Brouillon_Vente construit depuis la dictée — `null` tant qu'aucune
    /// transcription n'a été finalisée (R3.3).
    SaleDraft? draft,

    /// Message en français à présenter au commerçant
    /// (permission, dictée vide, commandes vocales, indisponibilité TTS…).
    /// Jamais de message « connexion requise » (R2.4) ni de token (R9.3).
    String? userMessage,

    /// `true` si la reconnaissance vocale est indisponible sur l'appareil ;
    /// les autres fonctions de l'accueil restent accessibles (R2.5).
    @Default(false) bool sttUnavailable,

    /// `true` si la synthèse vocale est indisponible ; la popup s'affiche sans
    /// relecture et sans erreur bloquante (R5.5).
    @Default(false) bool ttsUnavailable,

    /// Langue de reconnaissance appliquée à la session (défaut `fr-FR`,
    /// R3.4/R3.5).
    @Default('fr-FR') String recognitionLocale,

    /// Clé canonique du champ en cours de **redictée d'un seul champ**
    /// (Correction_STT, R19.4) — `null` lorsqu'aucune redictée ciblée n'est en
    /// cours (le cas échéant, une dictée finalisée remplace **tout** le
    /// brouillon).
    String? correctingField,

    /// `true` lorsqu'une `Correction_STT` (suggestion appliquée ou redictée
    /// d'un champ) vient de modifier le brouillon : une **confirmation
    /// explicite** est alors exigée avant toute persistance (R19.7). Remis à
    /// `false` par `confirm`/`cancel`/nouvelle capture.
    @Default(false) bool awaitingCorrectionConfirmation,
  }) = _VoiceFirstState;
}
