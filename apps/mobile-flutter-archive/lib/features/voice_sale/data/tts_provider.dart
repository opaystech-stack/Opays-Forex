import 'package:flutter_tts/flutter_tts.dart';

/// TtsProvider — abstraction de **synthèse vocale** (Text-To-Speech) du
/// Module_TTS (Requirement 5).
///
/// ## Pourquoi une abstraction
/// L'implémentation concrète (paquet `flutter_tts`) est isolée derrière ce
/// contrat afin de respecter l'abstraction `TtsProvider` imposée par le steering
/// (`tech.md`) : modèles vocaux **interchangeables** — `flutter_tts` (TTS natif)
/// au MVP, VoxCPM différé en V2 — sans toucher au métier. La couche
/// `application` (`VoiceSaleController`) ne dépend que de cette interface, jamais
/// du plugin, ce qui la rend testable / mockable.
///
/// ## Dégradation gracieuse (offline-first, « jamais de blocage »)
/// Si la synthèse vocale est indisponible sur l'appareil, [isAvailable] renvoie
/// `false` ; la Popup_Confirmation s'affiche alors **sans** relecture et **sans
/// erreur bloquante** (R5.5). La synthèse s'exécute sur l'appareil, sans
/// dépendance réseau.
abstract class TtsProvider {
  /// `true` si la synthèse vocale est disponible sur l'appareil (R5.5).
  Future<bool> isAvailable();

  /// Énonce [text] dans la langue [localeId] (français par défaut, R5.1/5.2).
  Future<void> speak(String text, {String localeId = 'fr-FR'});

  /// Interrompt immédiatement tout énoncé en cours (R5.3).
  Future<void> stop();
}

/// Implémentation concrète de [TtsProvider] adossée au paquet `flutter_tts`.
///
/// La synthèse s'exécute **sur l'appareil** (privacy-by-design, steering IA &
/// données) : aucun texte n'est téléversé, aucun appel réseau bloquant n'est
/// requis pour relire un récapitulatif (cohérent offline-first).
///
/// Le moteur sous-jacent est injectable pour les tests ; en production, une
/// instance par défaut de [FlutterTts] est utilisée.
class FlutterTtsProvider implements TtsProvider {
  FlutterTtsProvider([FlutterTts? tts]) : _tts = tts ?? FlutterTts();

  final FlutterTts _tts;

  @override
  Future<bool> isAvailable() async {
    try {
      // `getLanguages` renvoie la liste des langues prises en charge par le
      // moteur natif ; une liste non vide indique un moteur TTS opérationnel.
      final languages = await _tts.getLanguages;
      return languages is List && languages.isNotEmpty;
    } catch (_) {
      // Toute défaillance du moteur est traitée comme « indisponible » : on ne
      // laisse jamais une exception remonter en crash (R5.5).
      return false;
    }
  }

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {
    if (text.isEmpty) return;
    await _tts.setLanguage(localeId);
    await _tts.speak(text);
  }

  @override
  Future<void> stop() => Future<void>.value(_tts.stop());
}
