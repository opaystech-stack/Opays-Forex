/// Résultat partiel ou final d'une session d'écoute vocale (STT).
///
/// `transcript` est le texte reconnu cumulé ; `isFinal` indique que le moteur a
/// figé sa transcription (fin d'énoncé). Les résultats partiels permettent un
/// retour visuel temps réel, le résultat final déclenche la construction du
/// brouillon de vente.
class SttResult {
  const SttResult({required this.transcript, required this.isFinal});

  final String transcript;
  final bool isFinal;
}

/// SttService — abstraction de reconnaissance vocale (Speech-To-Text).
///
/// ## Pourquoi une abstraction
/// L'implémentation concrète (paquet `speech_to_text`) est isolée derrière cette
/// interface afin de :
/// - rester **testable / mockable** : la couche `application`
///   (`VoiceSaleController`) ne dépend que de ce contrat, jamais du plugin ;
/// - respecter l'abstraction `SttProvider` imposée par le steering (modèles
///   vocaux interchangeables : `speech_to_text` au MVP, Whisper on-device ensuite).
///
/// ## Privacy-by-design (steering IA & données)
/// La reconnaissance vocale s'exécute **sur l'appareil** : la voix ne quitte pas
/// le téléphone, aucun appel réseau bloquant n'est requis (cohérent offline-first,
/// R10.4). Les implémentations ne doivent pas téléverser l'audio sans consentement.
abstract class SttService {
  /// Prépare le moteur (permissions micro, disponibilité). Retourne `false` si
  /// la dictée n'est pas disponible (permission refusée, matériel absent) ; dans
  /// ce cas l'appelant reste sur la saisie manuelle, sans blocage.
  Future<bool> initialize();

  /// Vrai si le moteur est initialisé et disponible pour écouter.
  bool get isAvailable;

  /// Démarre l'écoute. Chaque résultat (partiel puis final) est transmis à
  /// [onResult]. [localeId] force le français par défaut (R19.7).
  Future<void> startListening({
    required void Function(SttResult result) onResult,
    String localeId = 'fr_FR',
  });

  /// Arrête l'écoute en conservant le dernier résultat reconnu.
  Future<void> stopListening();

  /// Annule l'écoute en cours et écarte tout résultat partiel.
  Future<void> cancel();
}
