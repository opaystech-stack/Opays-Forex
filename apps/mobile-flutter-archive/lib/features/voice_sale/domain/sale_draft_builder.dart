import '../../../domain/money.dart';
import '../data/product_resolver.dart';
import 'sale_draft.dart';

/// SaleDraftBuilder — conversion **pure** d'une transcription vocale française
/// en [SaleDraft] (Brouillon_Vente mono-ligne), Requirements 3.3 / 3.6.
///
/// ## Rôle
/// Lorsque la dictée est finalisée (R3.2), l'orchestrateur passe le texte brut à
/// ce constructeur (R3.3). Le résultat est un [SaleDraft] **en mémoire
/// uniquement** (R3.7) qui devra franchir la Popup_Confirmation avant toute
/// validation. Aucune persistance, aucun réseau : la logique est totalement
/// déterministe et testable par propriétés.
///
/// ## Champs extraits (vente bien formée : quantité, produit, prix unitaire)
/// Pour une phrase comme « 3 robes à 5000 francs » :
/// - **quantité** : le premier nombre dicté (`3`) ;
/// - **prix unitaire** : le nombre rattaché à un marqueur de prix (« à », « à »,
///   « pour », « prix ») ou à une devise (« francs », « fc », « dollars »…),
///   sinon le dernier nombre dicté (`5000`) ;
/// - **nom de produit** : les mots restants, hors nombres, devises, verbes et
///   mots-outils (`robes`).
///
/// Chaque champ absent de la dictée reste [DraftField.missing] (« à compléter »,
/// R4.7) : un brouillon partiel est produit sans bloquer le flux. **Seule** une
/// transcription vide ou blanche ne produit **aucun** brouillon (`null`, R3.6).
///
/// ## Robustesse (français)
/// La reconnaissance est insensible à la casse, aux accents et à la ponctuation
/// (cohérent avec `TranscriptParser`/`IntentRecognizer`). Les nombres sont
/// reconnus en chiffres (`5000`, `5 000`, `5.000`, `5000,50`) **et** en toutes
/// lettres (`cinq mille`, `deux cents`, `vingt mille`…). La devise dictée est
/// détectée pour porter le bon nombre de décimales ; à défaut, [defaultCurrency]
/// s'applique.
///
/// ## Unités mineures
/// Le prix dicté est exprimé en unités **majeures** (ce que prononce le
/// commerçant) puis converti en unités **mineures** selon la devise
/// ([minorUnitDigits]) — p. ex. « 5000 FC » ⇒ `500000` (CDF, 2 décimales),
/// « 5000 FCFA » ⇒ `5000` (XOF, 0 décimale). Le total dérive ensuite de la
/// logique monétaire partagée via [SaleDraft.totalMinor] (aucune duplication).
class SaleDraftBuilder {
  /// Construit un constructeur de brouillon.
  ///
  /// [defaultCurrency] s'applique lorsqu'aucune devise n'est dictée (RDC : CDF).
  /// [productResolver] est le point d'extension de résolution produit
  /// (Requirement 10) ; par défaut [UnresolvedProductResolver] (ne résout rien,
  /// produit « non résolu » sans bloquer le flux — R10.2/10.3).
  const SaleDraftBuilder({
    this.defaultCurrency = Currency.cdf,
    this.productResolver = const UnresolvedProductResolver(),
  });

  /// Devise utilisée si aucune n'est reconnue dans la dictée.
  final Currency defaultCurrency;

  /// Source de résolution produit substituable (R10.1).
  final ProductResolver productResolver;

  /// Construit un [SaleDraft] depuis [transcript].
  ///
  /// Retourne `null` si [transcript] est vide ou ne contient que des espaces
  /// (R3.6) — aucun brouillon n'est alors créé. Sinon, retourne un brouillon
  /// dont chaque champ reconnu est `present` et chaque champ absent `missing`.
  SaleDraft? build(String transcript) {
    if (transcript.trim().isEmpty) return null;

    // Pré-traitement : fusion des groupes de milliers ("5 000" / "5.000" -> "5000").
    final preprocessed = _mergeThousandGroups(transcript);

    // Tokenisation alignée : token brut (affichage) + token normalisé (analyse).
    final rawTokens = preprocessed.split(RegExp(r'\s+'))
      ..removeWhere((t) => t.trim().isEmpty);
    final normTokens = rawTokens.map(_normalize).toList(growable: false);

    // Détection des "spans" de nombres (chiffres ou nombres en toutes lettres).
    final numberSpans = _findNumberSpans(normTokens);
    final numberIndices = <int>{
      for (final span in numberSpans)
        for (var i = span.start; i <= span.end; i++) i,
    };

    final currency = _detectCurrency(normTokens) ?? defaultCurrency;

    // Détermination quantité / prix parmi les spans reconnus.
    final priceSpan = _selectPriceSpan(numberSpans, normTokens);
    final quantitySpan = _selectQuantitySpan(numberSpans, priceSpan);

    final quantity = _quantityField(quantitySpan);
    final unitPrice = _unitPriceField(priceSpan, currency);
    final productName =
        _productNameField(rawTokens, normTokens, numberIndices, currency);

    final resolution = productName.valueOrNull == null
        ? null
        : productResolver.resolve(productName.valueOrNull!);

    return SaleDraft(
      productName: _resolvedName(productName, resolution),
      quantity: quantity,
      unitPriceMinor: unitPrice,
      currency: currency,
      rawTranscript: transcript,
      productResolved: resolution is ProductResolutionResolved,
    );
  }

  // --- Quantité --------------------------------------------------------------

  DraftField<int> _quantityField(_NumberSpan? span) {
    if (span == null) return const DraftField<int>.missing();
    final value = span.value.round();
    if (value <= 0) return const DraftField<int>.missing();
    return DraftField<int>.present(value);
  }

  // --- Prix unitaire ---------------------------------------------------------

  DraftField<int> _unitPriceField(_NumberSpan? span, Currency currency) {
    if (span == null) return const DraftField<int>.missing();
    final scale = _pow10(minorUnitDigits(currency));
    final minor = (span.value * scale).round();
    if (minor < 0) return const DraftField<int>.missing();
    return DraftField<int>.present(minor);
  }

  // --- Nom de produit --------------------------------------------------------

  DraftField<String> _productNameField(
    List<String> rawTokens,
    List<String> normTokens,
    Set<int> numberIndices,
    Currency currency,
  ) {
    final parts = <String>[];
    for (var i = 0; i < rawTokens.length; i++) {
      if (numberIndices.contains(i)) continue;
      final norm = normTokens[i];
      if (norm.isEmpty) continue;
      if (_currencyWords.containsKey(norm)) continue;
      if (_stopWords.contains(norm)) continue;
      final cleaned = _trimEdgePunctuation(rawTokens[i]);
      if (cleaned.isEmpty) continue;
      parts.add(cleaned);
    }
    if (parts.isEmpty) return const DraftField<String>.missing();
    return DraftField<String>.present(parts.join(' '));
  }

  DraftField<String> _resolvedName(
    DraftField<String> spoken,
    ProductResolution? resolution,
  ) {
    if (resolution is ProductResolutionResolved) {
      return DraftField<String>.present(resolution.name);
    }
    return spoken;
  }

  // --- Sélection des spans ---------------------------------------------------

  /// Le span de prix est celui rattaché à un marqueur de prix (« à », « pour »,
  /// « prix »…) qui le précède, ou à une devise qui le suit. À défaut, et s'il
  /// existe au moins deux nombres, le **dernier** nombre est considéré prix.
  _NumberSpan? _selectPriceSpan(List<_NumberSpan> spans, List<String> norm) {
    if (spans.isEmpty) return null;
    for (final span in spans) {
      final before = span.start > 0 ? norm[span.start - 1] : null;
      final after = span.end + 1 < norm.length ? norm[span.end + 1] : null;
      if (before != null && _priceMarkers.contains(before)) return span;
      if (after != null && _currencyWords.containsKey(after)) return span;
    }
    if (spans.length >= 2) return spans.last;
    // Un seul nombre sans marqueur ni devise : ce n'est pas un prix (c'est une
    // quantité). Le prix reste « à compléter ».
    return null;
  }

  /// La quantité est le premier nombre dicté distinct du span de prix.
  _NumberSpan? _selectQuantitySpan(
    List<_NumberSpan> spans,
    _NumberSpan? priceSpan,
  ) {
    for (final span in spans) {
      if (identical(span, priceSpan)) continue;
      return span;
    }
    return null;
  }

  // --- Détection des nombres -------------------------------------------------

  List<_NumberSpan> _findNumberSpans(List<String> norm) {
    // Étape 1 : marquer les tokens "numériques" (chiffres ou mots-nombres,
    // hors connecteur « et »).
    final numeric = List<bool>.filled(norm.length, false);
    for (var i = 0; i < norm.length; i++) {
      if (_isNumericToken(norm[i])) numeric[i] = true;
    }
    // Étape 2 : inclure « et » uniquement entre deux tokens numériques
    // (« vingt et un »), jamais comme connecteur de produit (« perles et or »).
    final included = List<bool>.of(numeric);
    for (var i = 1; i < norm.length - 1; i++) {
      if (norm[i] == 'et' && numeric[i - 1] && numeric[i + 1]) {
        included[i] = true;
      }
    }
    // Étape 3 : regrouper les runs contigus en spans et calculer leur valeur.
    final spans = <_NumberSpan>[];
    var i = 0;
    while (i < norm.length) {
      if (!included[i]) {
        i++;
        continue;
      }
      var j = i;
      while (j + 1 < norm.length && included[j + 1]) {
        j++;
      }
      final value = _evaluateNumberSpan(norm.sublist(i, j + 1));
      if (value != null) {
        spans.add(_NumberSpan(start: i, end: j, value: value));
      }
      i = j + 1;
    }
    return spans;
  }

  bool _isNumericToken(String token) {
    if (_digitValue(token) != null) return true;
    return _wordUnits.containsKey(token) || _wordScales.containsKey(token);
  }

  /// Valeur d'un token chiffré (avec décimale optionnelle : `5000`, `5000,50`).
  double? _digitValue(String token) {
    if (!RegExp(r'^\d+([.,]\d+)?$').hasMatch(token)) return null;
    return double.tryParse(token.replaceAll(',', '.'));
  }

  /// Évalue un span de tokens-nombres en une valeur. Privilégie un token chiffré
  /// si présent, sinon agrège les mots-nombres français.
  double? _evaluateNumberSpan(List<String> tokens) {
    for (final t in tokens) {
      final d = _digitValue(t);
      if (d != null) return d;
    }
    return _evaluateFrenchWords(tokens);
  }

  /// Agrégation additive/multiplicative des nombres français en toutes lettres.
  double? _evaluateFrenchWords(List<String> tokens) {
    var total = 0;
    var current = 0;
    var any = false;
    for (final t in tokens) {
      if (t == 'et') continue;
      final unit = _wordUnits[t];
      if (unit != null) {
        // « quatre vingt » (non trait-d'union) -> 80.
        if (current == 4 && (t == 'vingt' || t == 'vingts')) {
          current = 80;
        } else {
          current += unit;
        }
        any = true;
        continue;
      }
      final scale = _wordScales[t];
      if (scale != null) {
        if (scale >= 1000) {
          total += (current == 0 ? 1 : current) * scale;
          current = 0;
        } else {
          // « cent » : multiplie le groupe courant.
          current = (current == 0 ? 1 : current) * scale;
        }
        any = true;
        continue;
      }
    }
    if (!any) return null;
    return (total + current).toDouble();
  }

  // --- Devise ----------------------------------------------------------------

  Currency? _detectCurrency(List<String> norm) {
    for (final token in norm) {
      final c = _currencyWords[token];
      if (c != null) return c;
    }
    return null;
  }

  // --- Normalisation / utilitaires ------------------------------------------

  /// Fusionne les séparateurs de milliers entre groupes de 3 chiffres
  /// (« 5 000 » / « 5.000 » -> « 5000 »), sans toucher aux décimales (« 5000,50 »).
  static String _mergeThousandGroups(String input) {
    final re = RegExp(r'(\d)[ .](\d{3})(?!\d)');
    var out = input;
    while (re.hasMatch(out)) {
      out = out.replaceAllMapped(re, (m) => '${m[1]}${m[2]}');
    }
    return out;
  }

  /// Normalise un token : minuscules, accents retirés, ponctuation de bord
  /// neutralisée. Conserve chiffres, lettres, trait d'union et séparateur
  /// décimal interne (cohérent avec `TranscriptParser`).
  static String _normalize(String input) {
    final lower = input.toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      buffer.write(_stripAccent(String.fromCharCode(rune)));
    }
    final deaccented = buffer.toString();
    // Garde a-z, 0-9, trait d'union et séparateurs décimaux ; le reste -> espace.
    final cleaned = deaccented.replaceAll(RegExp('[^a-z0-9,.-]'), ' ');
    return cleaned.replaceAll(RegExp(r'\s+'), ' ').trim();
  }

  /// Retire la ponctuation en début/fin d'un token brut (affichage produit).
  static String _trimEdgePunctuation(String raw) {
    return raw.replaceAll(RegExp(r'^[^\p{L}\p{N}]+', unicode: true), '').replaceAll(
          RegExp(r'[^\p{L}\p{N}]+$', unicode: true),
          '',
        );
  }

  static int _pow10(int digits) {
    var result = 1;
    for (var i = 0; i < digits; i++) {
      result *= 10;
    }
    return result;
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

  // --- Lexiques --------------------------------------------------------------

  /// Unités et dizaines françaises (valeurs additives).
  static const Map<String, int> _wordUnits = {
    'zero': 0,
    'un': 1, 'une': 1,
    'deux': 2, 'trois': 3, 'quatre': 4, 'cinq': 5, 'six': 6, 'sept': 7,
    'huit': 8, 'neuf': 9, 'dix': 10, 'onze': 11, 'douze': 12, 'treize': 13,
    'quatorze': 14, 'quinze': 15, 'seize': 16,
    'dix-sept': 17, 'dix-huit': 18, 'dix-neuf': 19,
    'vingt': 20, 'vingts': 20, 'trente': 30, 'quarante': 40, 'cinquante': 50,
    'soixante': 60,
    'soixante-dix': 70, 'quatre-vingt': 80, 'quatre-vingts': 80,
    'quatre-vingt-dix': 90,
  };

  /// Multiplicateurs d'échelle français.
  static const Map<String, int> _wordScales = {
    'cent': 100, 'cents': 100,
    'mille': 1000, 'milles': 1000,
    'million': 1000000, 'millions': 1000000,
  };

  /// Devises reconnues à partir de mots dictés (porte les décimales d'affichage).
  static const Map<String, Currency> _currencyWords = {
    'franc': Currency.cdf, 'francs': Currency.cdf,
    'fc': Currency.cdf, 'fcs': Currency.cdf, 'cdf': Currency.cdf,
    'dollar': Currency.usd, 'dollars': Currency.usd, 'usd': Currency.usd,
    'fcfa': Currency.xof, 'cfa': Currency.xof, 'xof': Currency.xof,
    'xaf': Currency.xaf,
    'naira': Currency.ngn, 'nairas': Currency.ngn, 'ngn': Currency.ngn,
    'cedi': Currency.ghs, 'cedis': Currency.ghs, 'ghs': Currency.ghs,
  };

  /// Marqueurs introduisant un prix.
  static const Set<String> _priceMarkers = {
    'a', 'au', 'pour', 'prix', 'cout', 'coute', 'coutent', 'vaut', 'valent',
  };

  /// Mots-outils ignorés dans le nom de produit (verbes, articles, connecteurs).
  static const Set<String> _stopWords = {
    'je', 'j', 'tu', 'on', 'vends', 'vendre', 'vendu', 'vend', 'vente',
    'ajoute', 'ajouter', 'met', 'mets', 'mettre', 'fais', 'fait', 'font',
    'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'd', 'l',
    'a', 'au', 'aux', 'pour', 'prix', 'et', 'avec', 'ca', 'cela', 'x',
    'cout', 'coute', 'coutent', 'vaut', 'valent',
  };
}

/// _NumberSpan — plage contiguë de tokens-nombres et sa valeur évaluée.
class _NumberSpan {
  const _NumberSpan({
    required this.start,
    required this.end,
    required this.value,
  });

  /// Index du premier token (inclus).
  final int start;

  /// Index du dernier token (inclus).
  final int end;

  /// Valeur numérique évaluée (unités majeures).
  final double value;
}
