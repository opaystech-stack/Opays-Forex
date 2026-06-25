import '../../../core/db/app_database.dart';
import 'extracted_item.dart';
import 'match_candidate.dart';

/// FuzzyMatcher — Fuzzy_Match d'un Article_Extrait au Catalogue (R11.2).
///
/// Abstraction **pure** (couche Domain, Clean Architecture) qui rapproche un
/// [ExtractedItem] des produits existants du Catalogue de la Boutique_Active.
/// Elle produit une liste de [MatchCandidate] :
///
/// * **issus exclusivement du Catalogue fourni** — chaque `productId` retourné
///   appartient à un [Product] du `catalogue` passé en argument ; aucun candidat
///   n'est inventé ni emprunté à une autre source ;
/// * **triés par score de similarité décroissant** — le candidat le plus
///   probable apparaît en premier.
///
/// Le `catalogue` est la liste des produits de la Boutique_Active (déjà filtrée
/// par `store_id` en amont, dans la couche Data). Le `FuzzyMatcher` ne réalise
/// aucun accès réseau ni base de données : il opère sur des données pures et
/// déterministes, ce qui le rend testable par property-based testing.
///
/// C'est un **point d'extension** substituable (interface), pas un simple
/// utilitaire : on peut brancher une autre stratégie de similarité sans toucher
/// aux appelants.
// ignore: one_member_abstracts
abstract class FuzzyMatcher {
  /// Retourne les candidats du `catalogue` rapprochés de `item`, triés par
  /// score de similarité décroissant. Tous les candidats appartiennent au
  /// `catalogue` (R11.2).
  List<MatchCandidate> match(ExtractedItem item, List<Product> catalogue);
}

/// Implémentation par défaut du [FuzzyMatcher] fondée sur une mesure de
/// similarité textuelle **normalisée dans `[0, 1]`** combinant :
///
/// * la **similarité de Levenshtein normalisée** sur la chaîne entière
///   (robuste aux fautes de frappe / variantes de caractères) ;
/// * le **coefficient de Dice sur les jetons** (robuste à l'ordre des mots et
///   aux mots superflus).
///
/// Le score retenu est le **maximum** des deux mesures : un fort recouvrement de
/// mots-clés comme une faible distance d'édition suffisent à classer un produit
/// en tête. Les chaînes sont normalisées (minuscules, accents retirés,
/// ponctuation neutralisée, espaces compactés) avant comparaison.
///
/// Garanties (vérifiées par la Propriété 13) :
/// * tout candidat retourné provient du `catalogue` fourni ;
/// * la liste est triée par `score` décroissant (départage déterministe par
///   nom puis `productId` pour une sortie stable).
class TokenSimilarityFuzzyMatcher implements FuzzyMatcher {
  /// Crée un matcher.
  ///
  /// [minScore] : seuil minimal (dans `[0, 1]`) en deçà duquel un produit n'est
  /// pas proposé comme candidat. Par défaut `0`, donc tout le catalogue est
  /// classé. [maxCandidates] : nombre maximal de candidats retournés (les
  /// meilleurs) ; `null` = pas de limite.
  const TokenSimilarityFuzzyMatcher({
    this.minScore = 0.0,
    this.maxCandidates,
  });

  /// Seuil minimal de score pour proposer un candidat.
  final double minScore;

  /// Nombre maximal de candidats retournés, ou `null` pour tous.
  final int? maxCandidates;

  @override
  List<MatchCandidate> match(ExtractedItem item, List<Product> catalogue) {
    final query = _normalize(item.label);
    final queryTokens = _tokenize(query);

    final candidates = <MatchCandidate>[];
    for (final product in catalogue) {
      final target = _normalize(product.name);
      final score = _similarity(query, queryTokens, target);
      if (score < minScore) continue;
      candidates.add(
        MatchCandidate.of(
          productId: product.id,
          name: product.name,
          score: score,
        ),
      );
    }

    // Tri par score décroissant ; départage déterministe (nom puis productId)
    // pour une sortie stable et reproductible.
    candidates.sort((a, b) {
      final byScore = b.score.compareTo(a.score);
      if (byScore != 0) return byScore;
      final byName = a.name.compareTo(b.name);
      if (byName != 0) return byName;
      return a.productId.compareTo(b.productId);
    });

    final limit = maxCandidates;
    if (limit != null && limit >= 0 && candidates.length > limit) {
      return List<MatchCandidate>.unmodifiable(candidates.sublist(0, limit));
    }
    return List<MatchCandidate>.unmodifiable(candidates);
  }

  /// Similarité combinée dans `[0, 1]` entre la requête et une cible normalisées.
  double _similarity(
    String query,
    List<String> queryTokens,
    String target,
  ) {
    if (query.isEmpty && target.isEmpty) return 0;
    final levenshtein = _normalizedLevenshtein(query, target);
    final dice = _tokenDice(queryTokens, _tokenize(target));
    return levenshtein >= dice ? levenshtein : dice;
  }
}

/// Similarité de Levenshtein normalisée dans `[0, 1]` :
/// `1 - distance / max(longueurs)`. Deux chaînes vides ⇒ `0` (aucun signal).
double _normalizedLevenshtein(String a, String b) {
  if (a == b) return a.isEmpty ? 0 : 1;
  if (a.isEmpty || b.isEmpty) return 0;
  final distance = _levenshteinDistance(a, b);
  final longest = a.length > b.length ? a.length : b.length;
  final score = 1.0 - distance / longest;
  return score < 0 ? 0 : score;
}

/// Distance d'édition de Levenshtein (insertion/suppression/substitution),
/// implémentation à deux lignes (mémoire `O(min(n, m))`).
int _levenshteinDistance(String a, String b) {
  final n = a.length;
  final m = b.length;
  if (n == 0) return m;
  if (m == 0) return n;

  var previous = List<int>.generate(m + 1, (i) => i);
  var current = List<int>.filled(m + 1, 0);

  for (var i = 1; i <= n; i++) {
    current[0] = i;
    final ca = a.codeUnitAt(i - 1);
    for (var j = 1; j <= m; j++) {
      final cost = ca == b.codeUnitAt(j - 1) ? 0 : 1;
      final deletion = previous[j] + 1;
      final insertion = current[j - 1] + 1;
      final substitution = previous[j - 1] + cost;
      var min = deletion < insertion ? deletion : insertion;
      if (substitution < min) min = substitution;
      current[j] = min;
    }
    final tmp = previous;
    previous = current;
    current = tmp;
  }
  return previous[m];
}

/// Coefficient de Dice sur des ensembles de jetons, dans `[0, 1]` :
/// `2 * |A ∩ B| / (|A| + |B|)`. Listes vides ⇒ `0`.
double _tokenDice(List<String> a, List<String> b) {
  if (a.isEmpty || b.isEmpty) return 0;
  final setA = a.toSet();
  final setB = b.toSet();
  var intersection = 0;
  for (final token in setA) {
    if (setB.contains(token)) intersection++;
  }
  return 2.0 * intersection / (setA.length + setB.length);
}

/// Normalise une chaîne pour la comparaison : minuscules, accents retirés,
/// caractères non alphanumériques remplacés par des espaces, espaces compactés.
String _normalize(String input) {
  final lowered = input.toLowerCase();
  final buffer = StringBuffer();
  for (final rune in lowered.runes) {
    buffer.writeCharCode(_stripDiacritic(rune));
  }
  final deaccented = buffer.toString();
  final cleaned = deaccented.replaceAll(RegExp('[^a-z0-9]+'), ' ');
  return cleaned.trim().replaceAll(RegExp(r'\s+'), ' ');
}

/// Découpe une chaîne normalisée en jetons (mots) non vides.
List<String> _tokenize(String normalized) {
  if (normalized.isEmpty) return const <String>[];
  return normalized.split(' ').where((t) => t.isNotEmpty).toList();
}

/// Remplace les voyelles accentuées françaises courantes par leur équivalent
/// ASCII ; laisse les autres caractères inchangés.
int _stripDiacritic(int rune) {
  const map = <int, int>{
    0x00E0: 0x61, 0x00E1: 0x61, 0x00E2: 0x61, 0x00E3: 0x61, // à á â ã
    0x00E4: 0x61, 0x00E5: 0x61, // ä å
    0x00E7: 0x63, // ç
    0x00E8: 0x65, 0x00E9: 0x65, 0x00EA: 0x65, 0x00EB: 0x65, // è é ê ë
    0x00EC: 0x69, 0x00ED: 0x69, 0x00EE: 0x69, 0x00EF: 0x69, // ì í î ï
    0x00F1: 0x6E, // ñ
    0x00F2: 0x6F, 0x00F3: 0x6F, 0x00F4: 0x6F, 0x00F5: 0x6F, // ò ó ô õ
    0x00F6: 0x6F, // ö
    0x00F9: 0x75, 0x00FA: 0x75, 0x00FB: 0x75, 0x00FC: 0x75, // ù ú û ü
    0x00FD: 0x79, 0x00FF: 0x79, // ý ÿ
  };
  return map[rune] ?? rune;
}
