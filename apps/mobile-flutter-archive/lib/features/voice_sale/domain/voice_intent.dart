/// VoiceIntent — Intent_Vocal (Requirement 6) : commande de contrôle reconnue
/// dans la transcription pendant la Popup_Confirmation.
///
/// `aucun` signifie qu'aucune commande connue n'a été reconnue (R6.5) : c'est la
/// valeur de repli qui garantit que toute transcription laisse l'état inchangé
/// (cf. Property 2 du design).
enum VoiceIntent {
  /// Valider la vente — équivaut au bouton Confirmer (R6.2).
  confirmer,

  /// Abandonner la vente — équivaut au bouton Annuler (R6.3).
  annuler,

  /// Relancer la dictée pour corriger le brouillon (R6.4).
  corriger,

  /// Aucune commande reconnue (R6.5).
  aucun,
}

/// IntentRecognizer — reconnaissance **pure** et **totale** d'un [VoiceIntent]
/// français à partir d'une transcription libre (Requirements 6.1, 6.5).
///
/// ## Pureté et totalité
/// `recognize` est une fonction totale et déterministe : elle ne lit ni n'écrit
/// aucun état, ne déclenche aucun effet de bord, et renvoie **toujours** un
/// [VoiceIntent]. Toute entrée vide, blanche ou non reconnue retourne
/// [VoiceIntent.aucun] — c'est l'invariant de sûreté qui sous-tend Property 2
/// (« aucune commande ⇒ état inchangé »). Cela la rend directement testable par
/// propriétés.
///
/// ## Robustesse de la reconnaissance (français)
/// La reconnaissance est insensible :
/// - à la **casse** (« OUI » = « oui ») ;
/// - aux **accents** (« annulé » = « annule ») ;
/// - à la **ponctuation** (« oui, c'est bon ! » = « oui c est bon ») ;
/// - aux **mots environnants** (« alors oui vas-y » contient « oui »).
///
/// Elle s'appuie sur des **synonymes** par commande. Le rapprochement se fait sur
/// des **mots/expressions entiers** (et non des sous-chaînes) afin d'éviter les
/// faux positifs (p. ex. « bonbon » ne déclenche pas « bon »).
///
/// ## Priorité en cas d'ambiguïté
/// Si plusieurs familles de synonymes sont présentes, l'ordre de priorité est
/// **corriger › annuler › confirmer**. « corriger » est l'action la plus
/// spécifique (p. ex. « non, corrige »), et « annuler » prime sur « confirmer »
/// pour éviter toute validation accidentelle d'une vente.
class IntentRecognizer {
  /// Construit un reconnaisseur. Sans état : peut être instancié `const`.
  const IntentRecognizer();

  /// Synonymes normalisés de la commande **confirmer** (R6.1).
  static const List<String> confirmerSynonyms = [
    'oui',
    'ouais',
    'ouaip',
    'ok',
    'okay',
    'confirmer',
    'confirme',
    'valider',
    'valide',
    'valides',
    'c est bon',
    'c est ok',
    'c est correct',
    'c est ca',
    'bon',
    'd accord',
    'accord',
    'exact',
    'parfait',
    'correct',
    'vas y',
    'allez y',
    'go',
  ];

  /// Synonymes normalisés de la commande **annuler** (R6.1).
  static const List<String> annulerSynonyms = [
    'non',
    'nan',
    'annuler',
    'annule',
    'annulee',
    'stop',
    'stoppe',
    'stopper',
    'arreter',
    'arrete',
    'abandonner',
    'abandonne',
    'abandon',
    'laisse tomber',
    'efface',
    'effacer',
    'supprime',
    'supprimer',
    'jette',
  ];

  /// Synonymes normalisés de la commande **corriger** (R6.1).
  static const List<String> corrigerSynonyms = [
    'corriger',
    'corrige',
    'corrigez',
    'modifier',
    'modifie',
    'modifiez',
    'changer',
    'change',
    'changez',
    'rectifier',
    'rectifie',
    'refaire',
    'recommencer',
    'recommence',
    'reprendre',
    'reprends',
  ];

  /// Reconnaît le [VoiceIntent] présent dans [transcript].
  ///
  /// Fonction **totale** : retourne toujours un [VoiceIntent], et
  /// [VoiceIntent.aucun] pour toute entrée vide ou sans commande reconnue.
  ///
  /// En cas de présence simultanée de plusieurs familles de synonymes, la
  /// priorité **corriger › annuler › confirmer** s'applique.
  VoiceIntent recognize(String transcript) {
    // Padding par des espaces pour permettre un rapprochement mot/expression
    // entier via `contains(' synonyme ')` sans faux positifs de sous-chaîne.
    final normalized = ' ${_normalize(transcript)} ';
    if (normalized.trim().isEmpty) return VoiceIntent.aucun;

    if (_containsAny(normalized, corrigerSynonyms)) return VoiceIntent.corriger;
    if (_containsAny(normalized, annulerSynonyms)) return VoiceIntent.annuler;
    if (_containsAny(normalized, confirmerSynonyms)) {
      return VoiceIntent.confirmer;
    }
    return VoiceIntent.aucun;
  }

  /// `true` si [paddedText] (déjà normalisé et entouré d'espaces) contient l'un
  /// des [synonyms] en tant que mot/expression entier.
  static bool _containsAny(String paddedText, List<String> synonyms) {
    for (final synonym in synonyms) {
      if (paddedText.contains(' $synonym ')) return true;
    }
    return false;
  }

  /// Normalise un texte : minuscules, accents retirés, tout caractère non
  /// alphanumérique (ponctuation, apostrophes, traits d'union) remplacé par un
  /// espace, espaces multiples réduits. Cohérent avec `TranscriptParser`.
  static String _normalize(String input) {
    final lower = input.toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      buffer.write(_stripAccent(String.fromCharCode(rune)));
    }
    final deaccented = buffer.toString();
    final cleaned = deaccented.replaceAll(RegExp('[^a-z0-9]'), ' ');
    return cleaned.replaceAll(RegExp(r'\s+'), ' ').trim();
  }

  /// Translittération minimale des voyelles accentuées françaises courantes.
  static String _stripAccent(String char) {
    const map = {
      'à': 'a', 'â': 'a', 'ä': 'a',
      'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
      'î': 'i', 'ï': 'i',
      'ô': 'o', 'ö': 'o',
      'ù': 'u', 'û': 'u', 'ü': 'u',
      'ç': 'c',
    };
    return map[char] ?? char;
  }
}
