import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import '../../expenses/domain/expense_category.dart';

/// SuggestionDomain — domaine d'une [SuggestionProche] de la `Correction_STT`.
///
/// Détermine l'ensemble dans lequel les propositions sont puisées (R19.2,
/// R19.3) :
/// - [product] : le `Catalogue` de la Boutique_Active (produits) ;
/// - [expenseCategory] : l'ensemble fermé des `ExpenseCategory`.
enum SuggestionDomain {
  /// Champ produit — suggestions issues du `Catalogue` de la Boutique_Active.
  product,

  /// Champ catégorie — suggestions issues des `ExpenseCategory`.
  expenseCategory,
}

/// SuggestionProche — proposition de correction présentée comme **bouton à
/// toucher unique** dans la `Carte_Confirmation` (Requirement 19).
///
/// Type **immuable** et **pur** (aucune dépendance UI). Une suggestion porte :
/// - [value] : la valeur **canonique** de remplacement (nom de produit du
///   `Catalogue`, ou `expenseCategoryCode` d'une `ExpenseCategory`). C'est la
///   valeur appliquée au champ lorsqu'on touche la suggestion (R19.5) ;
/// - [label] : le libellé **français** affiché sur le bouton ;
/// - [score] : similarité ∈ [0, 1] (1 = identique) servant au tri décroissant.
///
/// Invariant (Property 21) : [value] appartient **toujours** à l'ensemble du
/// [SuggestionDomain] demandé — jamais une valeur inventée.
@immutable
class SuggestionProche {
  /// Construit une [SuggestionProche].
  const SuggestionProche({
    required this.value,
    required this.label,
    required this.score,
  });

  /// Valeur canonique de remplacement appliquée au champ (R19.5).
  final String value;

  /// Libellé français affiché sur le bouton de suggestion.
  final String label;

  /// Similarité phonétique/floue ∈ [0, 1] (tri décroissant).
  final double score;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is SuggestionProche &&
          runtimeType == other.runtimeType &&
          value == other.value &&
          label == other.label &&
          score == other.score;

  @override
  int get hashCode => Object.hash(value, label, score);

  @override
  String toString() =>
      'SuggestionProche(value: $value, label: $label, score: $score)';
}

/// PhoneticSuggester — point d'extension produisant des [SuggestionProche]
/// **phonétiques/floues** pour la `Correction_STT` (Requirement 19).
///
/// Le contrat est **synchrone, pur et non bloquant** (aucun réseau, aucune
/// persistance) : il peut être invoqué pendant l'affichage de la
/// Popup_Confirmation sans figer le flux (offline-first).
// ignore: one_member_abstracts
abstract class PhoneticSuggester {
  /// Propose les `Suggestion_Proche` les plus proches de [fieldValue] dans
  /// l'ensemble désigné par [domain] (R19.2, R19.3).
  ///
  /// Les suggestions sont triées par [SuggestionProche.score] décroissant et
  /// n'appartiennent qu'à l'ensemble du [domain] (Property 21). Une valeur de
  /// champ vide renvoie une liste vide.
  List<SuggestionProche> suggest(String fieldValue, SuggestionDomain domain);
}

/// FuzzyPhoneticSuggester — implémentation **pure** par défaut de
/// [PhoneticSuggester], fondée sur une similarité combinant :
/// 1. une distance d'édition (Levenshtein) **normalisée** sur le texte
///    sans accents (correspondance floue), et
/// 2. la même distance appliquée à une **clé phonétique** française simplifiée
///    (correspondance phonétique).
///
/// Le score retenu pour un candidat est le **maximum** des deux similarités.
///
/// ## Domaines
/// - [SuggestionDomain.product] : les candidats sont les noms du `catalogue` de
///   la **Boutique_Active** fournis à la construction (R19.2). Aucune valeur
///   hors `Catalogue` n'est jamais proposée.
/// - [SuggestionDomain.expenseCategory] : les candidats sont les six
///   `ExpenseCategory` (R19.3) ; la [SuggestionProche.value] est le
///   `expenseCategoryCode` stable et le [SuggestionProche.label] son libellé
///   français.
class FuzzyPhoneticSuggester implements PhoneticSuggester {
  /// Construit le suggéreur.
  ///
  /// [catalogue] est l'ensemble des noms de produits de la Boutique_Active
  /// (vide par défaut tant qu'aucune source n'est branchée — R10.3).
  /// [maxSuggestions] borne le nombre de propositions retournées et [minScore]
  /// le seuil minimal de similarité pour qu'un candidat soit proposé.
  FuzzyPhoneticSuggester({
    List<String> catalogue = const [],
    this.maxSuggestions = 3,
    this.minScore = 0.34,
  }) : _catalogue = List<String>.unmodifiable(catalogue);

  /// Noms de produits du `Catalogue` de la Boutique_Active (R19.2).
  final List<String> _catalogue;

  /// Nombre maximal de [SuggestionProche] retournées.
  final int maxSuggestions;

  /// Seuil minimal de similarité (∈ [0, 1]) pour proposer un candidat.
  final double minScore;

  /// Libellés français des `ExpenseCategory` (R19.3).
  static const Map<ExpenseCategory, String> _categoryLabels = {
    ExpenseCategory.transport: 'Transport',
    ExpenseCategory.loyer: 'Loyer',
    ExpenseCategory.electricite: 'Électricité',
    ExpenseCategory.salaires: 'Salaires',
    ExpenseCategory.achatMarchandise: 'Achat marchandise',
    ExpenseCategory.divers: 'Divers',
  };

  @override
  List<SuggestionProche> suggest(String fieldValue, SuggestionDomain domain) {
    final query = _normalize(fieldValue);
    if (query.isEmpty) return const [];

    final candidates = switch (domain) {
      SuggestionDomain.product => [
          for (final name in _catalogue)
            if (name.trim().isNotEmpty)
              SuggestionProche(
                value: name,
                label: name,
                score: _similarity(fieldValue, name),
              ),
        ],
      SuggestionDomain.expenseCategory => [
          for (final entry in _categoryLabels.entries)
            SuggestionProche(
              value: expenseCategoryCode(entry.key),
              label: entry.value,
              score: _similarity(fieldValue, entry.value),
            ),
        ],
    };

    final retained = candidates
        .where((c) => c.score >= minScore)
        .toList(growable: false)
      ..sort((a, b) => b.score.compareTo(a.score));

    if (retained.length <= maxSuggestions) return retained;
    return retained.sublist(0, maxSuggestions);
  }

  // --- Similarité ------------------------------------------------------------

  /// Similarité ∈ [0, 1] entre [a] et [b] : maximum de la similarité floue
  /// (texte sans accents) et de la similarité phonétique (clé française).
  static double _similarity(String a, String b) {
    final na = _normalize(a);
    final nb = _normalize(b);
    if (na.isEmpty || nb.isEmpty) return 0;

    final fuzzy = _ratio(na, nb);
    final phon = _ratio(_phoneticKey(na), _phoneticKey(nb));
    return math.max(fuzzy, phon);
  }

  /// Ratio de similarité = 1 − distance de Levenshtein normalisée.
  static double _ratio(String a, String b) {
    if (a.isEmpty && b.isEmpty) return 1;
    final maxLen = math.max(a.length, b.length);
    if (maxLen == 0) return 1;
    return 1 - _levenshtein(a, b) / maxLen;
  }

  /// Distance d'édition de Levenshtein (insertions/suppressions/substitutions).
  static int _levenshtein(String a, String b) {
    if (a == b) return 0;
    if (a.isEmpty) return b.length;
    if (b.isEmpty) return a.length;

    var previous = List<int>.generate(b.length + 1, (i) => i);
    var current = List<int>.filled(b.length + 1, 0);

    for (var i = 0; i < a.length; i++) {
      current[0] = i + 1;
      for (var j = 0; j < b.length; j++) {
        final cost = a.codeUnitAt(i) == b.codeUnitAt(j) ? 0 : 1;
        current[j + 1] = math.min(
          math.min(current[j] + 1, previous[j + 1] + 1),
          previous[j] + cost,
        );
      }
      final tmp = previous;
      previous = current;
      current = tmp;
    }
    return previous[b.length];
  }

  /// Clé phonétique française **simplifiée** : minuscule, sans accents, puis
  /// fusion des graphèmes équivalents à l'oreille (ph→f, qu→k, ch→x, gn→n,
  /// ou→u, ai/ei→e…), suppression du `h` muet et compression des doublons.
  ///
  /// L'objectif n'est pas l'exactitude linguistique mais le rapprochement de
  /// transcriptions STT proches à l'oreille (« loiyer » ≈ « loyer »).
  static String _phoneticKey(String input) {
    var s = _normalize(input);
    if (s.isEmpty) return s;

    const digraphs = <String, String>{
      'ph': 'f',
      'qu': 'k',
      'ch': 'x',
      'gn': 'n',
      'eau': 'o',
      'au': 'o',
      'ou': 'u',
      'ai': 'e',
      'ei': 'e',
      'ay': 'e',
      'oy': 'oi',
    };
    for (final entry in digraphs.entries) {
      s = s.replaceAll(entry.key, entry.value);
    }

    final buffer = StringBuffer();
    for (var i = 0; i < s.length; i++) {
      final ch = s[i];
      if (ch == 'h') continue; // h muet
      // c dur/doux
      if (ch == 'c') {
        final next = i + 1 < s.length ? s[i + 1] : '';
        buffer.write(next == 'e' || next == 'i' || next == 'y' ? 's' : 'k');
        continue;
      }
      if (ch == 'q') {
        buffer.write('k');
        continue;
      }
      if (ch == 'z') {
        buffer.write('s');
        continue;
      }
      buffer.write(ch);
    }

    // Compression des lettres doublées (« ll » → « l »).
    final compressed = StringBuffer();
    String? prev;
    for (final ch in buffer.toString().split('')) {
      if (ch != prev) compressed.write(ch);
      prev = ch;
    }
    return compressed.toString();
  }

  /// Normalise : minuscule, accents retirés, conserve `[a-z0-9]`, condense les
  /// espaces. Cohérent avec la tokenisation FR du `SaleDraftBuilder`.
  static String _normalize(String input) {
    final lower = input.toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      buffer.write(_stripAccent(String.fromCharCode(rune)));
    }
    return buffer
        .toString()
        .split(RegExp('[^a-z0-9]+'))
        .where((t) => t.isNotEmpty)
        .join(' ');
  }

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
