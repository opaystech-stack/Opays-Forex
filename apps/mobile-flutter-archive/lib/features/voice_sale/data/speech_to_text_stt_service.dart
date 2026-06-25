import 'package:speech_to_text/speech_to_text.dart';

import '../domain/stt_service.dart';

/// Implémentation concrète de [SttService] adossée au paquet `speech_to_text`.
///
/// La reconnaissance s'exécute **sur l'appareil** (privacy-by-design, steering
/// IA & données) : aucun audio n'est téléversé, aucun appel réseau bloquant
/// n'est requis pour dicter une vente (cohérent offline-first, R10.4).
///
/// Le moteur sous-jacent est injectable pour les tests ; en production, une
/// instance par défaut de [SpeechToText] est utilisée.
class SpeechToTextSttService implements SttService {
  SpeechToTextSttService([SpeechToText? speech])
      : _speech = speech ?? SpeechToText();

  final SpeechToText _speech;
  bool _available = false;

  @override
  bool get isAvailable => _available;

  @override
  Future<bool> initialize() async {
    return _available = await _speech.initialize();
  }

  @override
  Future<void> startListening({
    required void Function(SttResult result) onResult,
    String localeId = 'fr_FR',
  }) async {
    if (!_available) return;
    await _speech.listen(
      // `localeId` reste l'API stable et largement supportée pour forcer le
      // français (R19.7) ; l'option typée équivalente varie selon les versions.
      // ignore: deprecated_member_use
      localeId: localeId,
      onResult: (result) => onResult(
        SttResult(
          transcript: result.recognizedWords,
          isFinal: result.finalResult,
        ),
      ),
    );
  }

  @override
  Future<void> stopListening() => _speech.stop();

  @override
  Future<void> cancel() => _speech.cancel();
}
