import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:speech_to_text/speech_to_text.dart';

/// Langue de reconnaissance par défaut du flux voice-first (R3.4).
const String kDefaultSttLocaleId = 'fr-FR';

/// Délai de silence par défaut avant finalisation de la dictée (R3.2).
const Duration kDefaultSttPauseFor = Duration(seconds: 2);

/// Événement de transcription émis pendant une session d'écoute (STT).
///
/// Un événement est soit **partiel** (le moteur reconnaît encore et le texte
/// peut changer, utilisé pour le retour visuel temps réel — R3.1), soit
/// **final** (le moteur a figé sa transcription après le silence — R3.2). La
/// construction du brouillon de vente n'est déclenchée que sur un événement
/// final.
@immutable
class TranscriptEvent {
  /// Crée un événement de transcription explicite.
  const TranscriptEvent({required this.transcript, required this.isFinal});

  /// Crée un événement **partiel** (transcription en cours, R3.1).
  const TranscriptEvent.partial(this.transcript) : isFinal = false;

  /// Crée un événement **final** (transcription figée, R3.2).
  const TranscriptEvent.finalized(this.transcript) : isFinal = true;

  /// Texte reconnu cumulé à cet instant.
  final String transcript;

  /// `true` lorsque le moteur a finalisé sa transcription (fin d'énoncé).
  final bool isFinal;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is TranscriptEvent &&
          other.transcript == transcript &&
          other.isFinal == isFinal;

  @override
  int get hashCode => Object.hash(transcript, isFinal);

  @override
  String toString() =>
      'TranscriptEvent(transcript: $transcript, isFinal: $isFinal)';
}

/// SttProvider — abstraction de reconnaissance vocale (Speech-To-Text).
///
/// ## Pourquoi une abstraction
/// Le moteur concret (paquet `speech_to_text` au MVP, Whisper on-device ou autre
/// ensuite) est isolé derrière ce contrat afin de rester **interchangeable** et
/// **mockable** (steering `tech.md` : modèles vocaux interchangeables). La couche
/// `application` ne dépend jamais directement du plugin.
///
/// ## Privacy-by-design & offline-first
/// La reconnaissance s'exécute **sur l'appareil** : la voix ne quitte pas le
/// téléphone et aucun appel réseau bloquant n'est requis (R2.3/R2.4).
abstract class SttProvider {
  /// Indique si la reconnaissance vocale est disponible sur l'appareil (R2.5).
  ///
  /// Retourne `false` si le moteur ne peut pas être initialisé (permission
  /// refusée, matériel absent) ; l'appelant conserve alors l'accès aux autres
  /// fonctions sans blocage.
  Future<bool> isAvailable();

  /// Démarre une session d'écoute et émet les transcriptions partielles puis la
  /// transcription finale (R3.1/R3.2).
  ///
  /// [localeId] force la langue de reconnaissance (défaut `fr-FR`, R3.4/R3.5).
  /// [pauseFor] est la durée de silence après laquelle la dictée est finalisée
  /// (défaut 2 s, R3.2). Le flux se ferme après l'émission de l'événement final
  /// ou lorsque [stop] est appelée.
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor,
  });

  /// Arrête la session d'écoute en cours en conservant le dernier résultat.
  Future<void> stop();
}

/// Implémentation de [SttProvider] adossée au paquet `speech_to_text`.
///
/// La reconnaissance s'exécute sur l'appareil (privacy-by-design). Le moteur
/// sous-jacent est injectable pour les tests ; en production une instance par
/// défaut de [SpeechToText] est utilisée.
class SpeechToTextSttProvider implements SttProvider {
  /// Crée le provider, en injectant éventuellement un moteur [SpeechToText]
  /// (utile pour les tests).
  SpeechToTextSttProvider([SpeechToText? speech])
      : _speech = speech ?? SpeechToText();

  final SpeechToText _speech;
  bool _initialized = false;
  StreamController<TranscriptEvent>? _controller;

  @override
  Future<bool> isAvailable() async {
    if (_initialized && _speech.isAvailable) {
      return true;
    }
    return _initialized = await _speech.initialize();
  }

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) {
    final controller = StreamController<TranscriptEvent>();
    _controller = controller;
    controller.onCancel = _handleCancel;
    unawaited(_beginSession(controller, localeId, pauseFor));
    return controller.stream;
  }

  Future<void> _beginSession(
    StreamController<TranscriptEvent> controller,
    String localeId,
    Duration pauseFor,
  ) async {
    final available = await isAvailable();
    if (!available) {
      // STT indisponible : on ferme le flux sans erreur bloquante (R2.5).
      await controller.close();
      return;
    }
    await _speech.listen(
      // `partialResults` est `true` par défaut : les transcriptions partielles
      // alimentent le retour visuel temps réel (R3.1).
      onResult: (result) {
        if (controller.isClosed) {
          return;
        }
        controller.add(
          TranscriptEvent(
            transcript: result.recognizedWords,
            isFinal: result.finalResult,
          ),
        );
        if (result.finalResult) {
          // Le silence a finalisé la dictée : on ferme le flux (R3.2).
          unawaited(controller.close());
        }
      },
      // Langue de reconnaissance (R3.4/R3.5) et silence de finalisation (R3.2)
      // passés via les options non dépréciées.
      listenOptions: SpeechListenOptions(
        localeId: localeId,
        pauseFor: pauseFor,
      ),
    );
  }

  Future<void> _handleCancel() => _speech.stop();

  @override
  Future<void> stop() async {
    await _speech.stop();
    final controller = _controller;
    if (controller != null && !controller.isClosed) {
      await controller.close();
    }
  }
}
