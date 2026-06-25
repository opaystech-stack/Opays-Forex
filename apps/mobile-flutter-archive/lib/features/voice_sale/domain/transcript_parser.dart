import '../../../domain/entities/cart_line.dart';
import '../../pos/domain/pos_models.dart';

/// TranscriptParser — conversion **pure** d'un transcript vocal en lignes de
/// panier ([CartLine]), par rapprochement avec le Catalogue local.
///
/// ## Rôle dans le pattern Gatekeeper
/// Cette logique vit dans la couche `domain` : elle ne lit ni n'écrit aucune
/// base, ne déclenche aucun réseau, et ne persiste rien. Elle produit seulement
/// des [CartLine] en mémoire, destinées à composer un `SaleDraft` qui devra
/// franchir le portail de confirmation avant toute écriture (voir
/// `VoiceSaleController`). Le texte vocal brut ne touche jamais SQLite.
///
/// ## Stratégie de reconnaissance (français, simplicité radicale)
/// Pour chaque produit du Catalogue, on cherche son nom (normalisé : minuscules,
/// sans accents, ponctuation neutralisée) dans le transcript normalisé. À chaque
/// occurrence trouvée, la quantité est déduite du nombre qui précède
/// immédiatement le nom — chiffres (`3`) ou nombres écrits en toutes lettres
/// (`trois`) de 1 à 20, plus quelques formes courantes (« une dizaine »…). À
/// défaut de quantité explicite, la quantité vaut 1.
///
/// Les produits non reconnus sont simplement ignorés (le contrôleur affichera un
/// message si aucune ligne n'est produite). Le catalogue est parcouru du nom le
/// plus long au plus court afin de privilégier les correspondances spécifiques
/// (« collier en perles » avant « collier »).
class TranscriptParser {
  const TranscriptParser();

  /// Nombres français écrits en toutes lettres (1 à 20) utilisés comme quantité.
  static const Map<String, int> _frenchNumbers = {
    'un': 1,
    'une': 1,
    'deux': 2,
    'trois': 3,
    'quatre': 4,
    'cinq': 5,
    'six': 6,
    'sept': 7,
    'huit': 8,
    'neuf': 9,
    'dix': 10,
    'onze': 11,
    'douze': 12,
    'treize': 13,
    'quatorze': 14,
    'quinze': 15,
    'seize': 16,
    'dix-sept': 17,
    'dixsept': 17,
    'dix-huit': 18,
    'dixhuit': 18,
    'dix-neuf': 19,
    'dixneuf': 19,
    'vingt': 20,
  };

  /// Analyse [transcript] et retourne les lignes de panier reconnues.
  ///
  /// Le résultat est vide si aucun produit du [catalog] n'est mentionné. Les
  /// lignes sont retournées dans l'ordre du catalogue (du nom le plus long au
  /// plus court) ; au plus une ligne par produit (les occurrences multiples d'un
  /// même produit cumulent leurs quantités).
  List<CartLine> parse(String transcript, List<PosProduct> catalog) {
    final normalizedTranscript = _normalize(transcript);
    if (normalizedTranscript.isEmpty) return const [];
    final tokens = normalizedTranscript.split(' ')
      ..removeWhere((t) => t.isEmpty);

    // Du nom le plus long (plus de mots) au plus court : priorité aux libellés
    // spécifiques pour éviter qu'un nom court masque un nom englobant.
    final ordered = [...catalog]..sort(
        (a, b) => _normalize(b.name).split(' ').length.compareTo(
              _normalize(a.name).split(' ').length,
            ),
      );

    // Marque les positions déjà attribuées à un produit afin qu'un nom plus
    // court (« collier ») ne re-matche pas à l'intérieur d'un nom plus long
    // déjà reconnu (« collier en perles »).
    final consumed = List<bool>.filled(tokens.length, false);

    final lines = <CartLine>[];
    for (final product in ordered) {
      final nameTokens = _normalize(product.name).split(' ')
        ..removeWhere((t) => t.isEmpty);
      if (nameTokens.isEmpty) continue;

      final quantity = _matchQuantity(tokens, nameTokens, consumed);
      if (quantity == null) continue;

      lines.add(
        CartLine(
          productId: product.id,
          name: product.name,
          unitPriceMinor: product.unitPriceMinor,
          quantity: quantity,
        ),
      );
    }
    return lines;
  }

  /// Recherche la séquence [nameTokens] dans [tokens] (hors positions déjà
  /// [consumed]). Retourne la quantité associée (somme si plusieurs occurrences),
  /// ou `null` si le produit n'est pas mentionné. Les positions reconnues sont
  /// marquées comme consommées.
  int? _matchQuantity(
    List<String> tokens,
    List<String> nameTokens,
    List<bool> consumed,
  ) {
    var total = 0;
    var found = false;
    for (var i = 0; i + nameTokens.length <= tokens.length; i++) {
      var match = true;
      for (var j = 0; j < nameTokens.length; j++) {
        if (consumed[i + j] || tokens[i + j] != nameTokens[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      found = true;
      for (var j = 0; j < nameTokens.length; j++) {
        consumed[i + j] = true;
      }
      final qty = i > 0 ? _quantityFromToken(tokens[i - 1]) : null;
      total += qty ?? 1;
    }
    return found ? total : null;
  }

  /// Interprète un token comme une quantité (chiffres ou nombre en lettres).
  int? _quantityFromToken(String token) {
    final asDigits = int.tryParse(token);
    if (asDigits != null && asDigits > 0) return asDigits;
    return _frenchNumbers[token];
  }

  /// Normalise un texte : minuscules, accents retirés, ponctuation remplacée par
  /// des espaces, espaces multiples réduits.
  static String _normalize(String input) {
    final lower = input.toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      final char = String.fromCharCode(rune);
      buffer.write(_stripAccent(char));
    }
    final deaccented = buffer.toString();
    final cleaned = deaccented.replaceAll(RegExp('[^a-z0-9-]'), ' ');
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
