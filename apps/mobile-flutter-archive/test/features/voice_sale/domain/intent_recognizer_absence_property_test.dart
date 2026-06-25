import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/domain/voice_intent.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 2 (volet
/// reconnaissance).
///
/// **Property 2 : Absence de commande => `VoiceIntent.aucun`.**
///
/// *Pour toute* phrase ne contenant aucun mot-commande reconnu,
/// `IntentRecognizer.recognize` renvoie `VoiceIntent.aucun`. Cela couvre aussi
/// les chaînes vides, blanches ou uniquement ponctuées.
///
/// **Validates: Requirements 6.5**
///
/// ## Stratégie de génération
/// On construit des phrases à partir d'un **vocabulaire de mots non-commande**.
/// Le vocabulaire est choisi de sorte qu'**aucun de ses mots, une fois
/// normalisé, n'est un synonyme connu** d'une commande, et qu'**aucun de ses
/// tokens n'apparaît dans un synonyme multi-mots** (« c est bon », « vas y »,
/// « laisse tomber », …). Comme les séparateurs insérés contiennent toujours au
/// moins une espace, deux mots du vocabulaire ne fusionnent jamais en un seul
/// token : aucune combinaison ne peut donc reconstituer une commande.
///
/// La sûreté vis-à-vis des **sous-chaînes** est démontrée par des mots comme
/// « bonbon » ou « bonjour » : ils contiennent « bon » (un synonyme de
/// confirmer) en sous-chaîne mais constituent des tokens distincts, et ne
/// doivent donc **pas** déclencher de reconnaissance.

/// Mots non-commande sûrs : aucun n'est un synonyme, et aucun n'est un token
/// figurant dans un synonyme (mono- ou multi-mots) de l'`IntentRecognizer`.
/// Plusieurs entrées (« bonbon », « bonjour », « accordeon ») contiennent un
/// synonyme en sous-chaîne pour exercer la sûreté de sous-chaîne.
const List<String> _vocabulary = <String>[
  'pomme',
  'banane',
  'sucre',
  'farine',
  'riz',
  'sel',
  'huile',
  'savon',
  'lait',
  'cafe',
  'pain',
  'tomate',
  'oignon',
  'poisson',
  'viande',
  'robe',
  'tissu',
  'perle',
  'collier',
  'chaussure',
  'telephone',
  'bonbon', // contient « bon » en sous-chaîne (sûreté de sous-chaîne)
  'bonjour', // contient « bon » en sous-chaîne
  'accordeon', // contient « accord » en sous-chaîne
  'merci',
  'salut',
  'madame',
  'monsieur',
  'magasin',
  'boutique',
  'article',
  'produit',
  'quantite',
  'kilo',
  'sachet',
  'carton',
  'bouteille',
  'paquet',
  'demain',
  'matin',
  'midi',
  'rouge',
  'bleu',
  'jaune',
];

/// Séparateurs insérés entre les mots. Chacun contient au moins une espace pour
/// garantir que deux mots restent des tokens distincts après normalisation.
const List<String> _separators = <String>[
  ' ',
  '  ',
  ', ',
  '. ',
  ' ! ',
  ' - ',
  ' ... ',
  '? ',
  " ' ",
];

/// Décore un mot en variant la casse, sans changer son token normalisé.
String _decorate(String word, int seed) {
  switch (seed.abs() % 4) {
    case 0:
      return word; // minuscules
    case 1:
      return word.toUpperCase(); // MAJUSCULES
    case 2:
      return word[0].toUpperCase() + word.substring(1); // Capitalisé
    default:
      // Ponctuation accolée — reste un token distinct après normalisation.
      return '$word!';
  }
}

/// Construit une phrase non-commande déterministe à partir d'une liste de
/// graines entières fournies par glados. Une liste vide produit la chaîne vide.
String _buildPhrase(List<int> seeds) {
  if (seeds.isEmpty) return '';
  final buffer = StringBuffer();
  for (var i = 0; i < seeds.length; i++) {
    final seed = seeds[i];
    final word = _vocabulary[seed.abs() % _vocabulary.length];
    buffer.write(_decorate(word, seed ~/ _vocabulary.length));
    if (i < seeds.length - 1) {
      buffer.write(_separators[seed.abs() % _separators.length]);
    }
  }
  return buffer.toString();
}

/// Chaînes dégénérées (vides / blanches / uniquement ponctuées) qui doivent
/// elles aussi être reconnues comme `VoiceIntent.aucun`.
const List<String> _degenerateInputs = <String>[
  '',
  ' ',
  '   ',
  '\t',
  '\n  \t',
  '!',
  '!!!',
  '...',
  ',',
  '? . !',
  '   ,  . ',
  '-- // **',
];

void main() {
  const recognizer = IntentRecognizer();

  // ---------------------------------------------------------------------------
  // Property 2 (volet reconnaissance) — Absence de commande => VoiceIntent.aucun
  // ---------------------------------------------------------------------------
  Glados(any.list(any.int), ExploreConfig(numRuns: 200)).test(
    'Feature: mobile-voice-first-ui, Property 2 — '
    'toute phrase sans mot-commande est reconnue comme VoiceIntent.aucun. '
    'Validates: Requirements 6.5',
    (seeds) {
      final phrase = _buildPhrase(seeds);

      expect(
        recognizer.recognize(phrase),
        VoiceIntent.aucun,
        reason: 'Une phrase sans commande doit renvoyer aucun : "$phrase"',
      );

      // Les chaînes dégénérées (vides/blanches/ponctuées) sont aussi « aucun ».
      for (final input in _degenerateInputs) {
        expect(
          recognizer.recognize(input),
          VoiceIntent.aucun,
          reason: 'Entrée dégénérée mal classée : "$input"',
        );
      }
    },
  );
}
