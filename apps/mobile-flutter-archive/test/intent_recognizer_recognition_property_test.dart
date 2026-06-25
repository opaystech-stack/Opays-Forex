import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/domain/voice_intent.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 1.
///
/// **Property 1 : Reconnaissance d'intent vocal.**
/// Pour toute phrase contenant un synonyme connu d'une commande de l'ensemble
/// { confirmer, annuler, corriger } (quelle que soit la casse, la ponctuation
/// ou les mots environnants), `IntentRecognizer` renvoie l'`Intent_Vocal`
/// correspondant.
///
/// **Validates: Requirements 6.1**
///
/// Cible sous test : [IntentRecognizer] (couche domain). Bibliothèque PBT :
/// `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// Chaque cas tire :
///  1. une **famille** de commande (corriger / annuler / confirmer) ;
///  2. une **graine** entière dont on dérive un `Random` déterministe.
/// À partir de la graine on : choisit un synonyme dans la **liste publique** de
/// la famille, change aléatoirement la casse, ajoute des accents et de la
/// ponctuation, puis enrobe le synonyme de **mots de bruit neutres**.
///
/// ## Respect de la priorité documentée (corriger › annuler › confirmer)
/// Le bruit est tiré d'un vocabulaire **exempt de tout synonyme** des trois
/// familles. Pour le cas positif d'une famille, on n'injecte donc jamais de
/// synonyme d'une famille de priorité supérieure : l'intent attendu est bien
/// celui de la famille tirée.

/// Familles de commande testées, dans l'ordre de priorité décroissante.
const int _kCorriger = 0;
const int _kAnnuler = 1;
const int _kConfirmer = 2;

/// Mots de bruit **neutres** : aucun n'est (ni ne compose) un synonyme connu
/// d'une des trois familles. Ils servent à enrober le synonyme sans jamais
/// changer l'intent attendu, quelle que soit la priorité.
const List<String> _noiseWords = <String>[
  'alors',
  'donc',
  'le',
  'la',
  'produit',
  'client',
  'monsieur',
  'madame',
  'voila',
  'euh',
  'ben',
  'vente',
  'puis',
  'ensuite',
  'maintenant',
  'svp',
  'merci',
  'patron',
  'ici',
  'vraiment',
];

/// Séparateurs (ponctuation) insérés **uniquement aux frontières de mots** —
/// jamais à l'intérieur d'un mot — afin de tester l'insensibilité à la
/// ponctuation sans casser les mots/expressions.
const List<String> _separators = <String>[' ', ', ', ' ! ', ' ? ', '. ', ' - '];

/// Voyelles de base et leurs variantes accentuées françaises (pour tester
/// l'insensibilité aux accents : toutes se ramènent à la voyelle de base).
const Map<String, List<String>> _accentVariants = <String, List<String>>{
  'a': <String>['a', 'à', 'â', 'ä'],
  'e': <String>['e', 'é', 'è', 'ê', 'ë'],
  'i': <String>['i', 'î', 'ï'],
  'o': <String>['o', 'ô', 'ö'],
  'u': <String>['u', 'ù', 'û', 'ü'],
  'c': <String>['c', 'ç'],
};

List<String> _familySynonyms(int family) {
  switch (family) {
    case _kCorriger:
      return IntentRecognizer.corrigerSynonyms;
    case _kAnnuler:
      return IntentRecognizer.annulerSynonyms;
    default:
      return IntentRecognizer.confirmerSynonyms;
  }
}

VoiceIntent _familyIntent(int family) {
  switch (family) {
    case _kCorriger:
      return VoiceIntent.corriger;
    case _kAnnuler:
      return VoiceIntent.annuler;
    default:
      return VoiceIntent.confirmer;
  }
}

/// Brouille la casse et les accents d'un synonyme **caractère par caractère**,
/// en préservant les espaces (frontières de mots des expressions multi-mots).
String _scramble(String synonym, Random r) {
  final sb = StringBuffer();
  for (final char in synonym.split('')) {
    if (char == ' ') {
      sb.write(' ');
      continue;
    }
    // Accentuation aléatoire des caractères de base concernés.
    var out = char;
    final variants = _accentVariants[char];
    if (variants != null) {
      out = variants[r.nextInt(variants.length)];
    }
    // Casse aléatoire.
    out = r.nextBool() ? out.toUpperCase() : out.toLowerCase();
    sb.write(out);
  }
  return sb.toString();
}

/// Tire 0..3 mots de bruit neutres.
List<String> _noise(Random r) {
  final count = r.nextInt(4);
  return List<String>.generate(
    count,
    (_) => _noiseWords[r.nextInt(_noiseWords.length)],
  );
}

/// Joint des fragments par des séparateurs (ponctuation/espaces) aléatoires.
String _join(List<String> parts, Random r) {
  final sb = StringBuffer();
  for (var i = 0; i < parts.length; i++) {
    if (i > 0) sb.write(_separators[r.nextInt(_separators.length)]);
    sb.write(parts[i]);
  }
  return sb.toString();
}

/// Compose une phrase : bruit + synonyme brouillé + bruit.
String _composePhrase(String synonym, Random r) {
  final scrambled = _scramble(synonym, r);
  final parts = <String>[..._noise(r), scrambled, ..._noise(r)];
  return _join(parts, r);
}

class _IntentCase {
  const _IntentCase(this.family, this.seed);
  final int family;
  final int seed;
}

Generator<_IntentCase> _intentCase() {
  return any.combine2(
    any.choose<int>(<int>[_kCorriger, _kAnnuler, _kConfirmer]),
    any.int,
    _IntentCase.new,
  );
}

void main() {
  group('Feature: mobile-voice-first-ui, Property 1', () {
    Glados<_IntentCase>(
      _intentCase(),
      ExploreConfig(numRuns: 300),
    ).test(
      'tout synonyme connu (casse/ponctuation/accents/bruit) est reconnu comme '
      "l'intent de sa famille (Validates: Requirements 6.1)",
      (_IntentCase c) {
        final r = Random(c.seed);
        final synonyms = _familySynonyms(c.family);
        final synonym = synonyms[r.nextInt(synonyms.length)];
        final expected = _familyIntent(c.family);

        final phrase = _composePhrase(synonym, r);

        expect(
          const IntentRecognizer().recognize(phrase),
          expected,
          reason: 'phrase « $phrase » (synonyme « $synonym ») doit donner '
              '$expected',
        );
      },
    );
  });
}
