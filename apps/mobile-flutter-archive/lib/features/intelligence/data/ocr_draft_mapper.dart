import '../../../domain/money.dart';
import '../domain/brouillon_alimentation.dart';
import '../domain/extracted_item.dart';

/// OcrDraftMapper — mapping `Service_OCR` → `BrouillonAlimentation` (R10.3).
///
/// Transforme la réponse de `POST /ai/ocr/invoice` (telle que produite par le
/// Backend / `services/ai`, miroir de `OcrInvoiceResult`) en un
/// [BrouillonAlimentation] révisable : **un [ExtractedItem] par Article_Extrait**
/// reflétant fidèlement son libellé, sa quantité et son prix d'achat unitaire
/// `unitCostMinor` (R10.3).
///
/// Contrat de réponse OCR pris en charge (tous les champs sont optionnels) :
/// ```json
/// {
///   "currency": "USD",
///   "lines": [
///     { "label": "Robe", "quantity": 3, "unitPriceMinor": 1200 }
///   ]
/// }
/// ```
/// Les clés de la liste d'articles acceptées sont `lines`, `items` ou
/// `articles` ; le coût unitaire est lu depuis `unitCostMinor` puis
/// `unitPriceMinor`. La devise d'une ligne (`currency`) prime sur la devise
/// globale de la facture, elle-même USD par défaut.
///
/// ## Validation `Money` (R11.4, R11.6, R18.3)
/// Un coût unitaire n'est retenu que s'il s'agit d'un **entier d'unités mineures
/// positif ou nul**. Toute valeur **absente, négative, flottante** (partie
/// fractionnaire non nulle) ou non numérique est **normalisée à `null`** : la
/// ligne reste présente dans le brouillon mais bloquera la validation tant
/// qu'un `unitCostMinor` valide n'aura pas été saisi (R11.4). On ne tronque
/// jamais un flottant en entier et on ne stocke jamais un coût négatif.
///
/// ## Désérialisation robuste
/// Le contenu OCR/Backend est traité comme une **donnée non fiable** : aucune
/// méthode ne lève sur un champ absent ou mal typé. Les éléments de la liste
/// d'articles qui ne sont pas des objets JSON sont ignorés silencieusement ;
/// les valeurs mal typées retombent sur des valeurs sûres.
class OcrDraftMapper {
  const OcrDraftMapper();

  /// Construit un [BrouillonAlimentation] rattaché à [storeId] depuis la
  /// réponse OCR brute [ocrResponse].
  BrouillonAlimentation toDraft(
    Map<String, dynamic> ocrResponse, {
    required String storeId,
    String draftId = '',
    StockFeedSource source = StockFeedSource.mobile,
  }) {
    return BrouillonAlimentation(
      id: draftId,
      storeId: storeId,
      source: source,
      items: toItems(ocrResponse),
    );
  }

  /// Convertit la liste d'Article_Extrait de [ocrResponse] en
  /// [ExtractedItem], en préservant l'ordre d'extraction.
  List<ExtractedItem> toItems(Map<String, dynamic> ocrResponse) {
    final defaultCurrency = _parseCurrency(ocrResponse['currency']);
    final rawLines = _extractLines(ocrResponse);
    return rawLines
        .map((line) => _lineToItem(line, defaultCurrency))
        .toList(growable: false);
  }

  /// Mappe une ligne OCR vers un [ExtractedItem] (logique pure, tolérante).
  ExtractedItem _lineToItem(Map<String, dynamic> line, Currency fallback) {
    return ExtractedItem(
      label: _asString(line['label'])?.trim() ?? '',
      quantity: _safeQuantity(line['quantity']),
      unitCost: _parseUnitCost(line, fallback),
      matchedProductId: _firstNonEmptyString([
        line['matchedProductId'],
        line['productId'],
      ]),
    );
  }
}

/// Récupère la liste d'articles, quelle que soit la clé utilisée par le
/// contrat OCR (`lines`, `items`, `articles`), en ne conservant que les
/// objets JSON (les éléments mal typés sont ignorés).
List<Map<String, dynamic>> _extractLines(Map<String, dynamic> json) {
  final raw = json['lines'] ?? json['items'] ?? json['articles'];
  if (raw is! List) return const <Map<String, dynamic>>[];
  return raw.whereType<Map<String, dynamic>>().toList(growable: false);
}

/// Quantité tolérante : accepte `num` ou chaîne numérique, borne à `>= 0`.
int _safeQuantity(Object? raw) {
  final value = _asInt(raw);
  if (value == null || value < 0) return 0;
  return value;
}

/// Construit le [Money] du coût unitaire si un montant **entier non négatif**
/// est lisible (`unitCostMinor` puis `unitPriceMinor`), sinon `null` (R11.4,
/// R18.3 : jamais de coût négatif ni flottant).
Money? _parseUnitCost(Map<String, dynamic> line, Currency fallback) {
  final minor = _asNonNegativeMinor(line['unitCostMinor']) ??
      _asNonNegativeMinor(line['unitPriceMinor']);
  if (minor == null) return null;
  return Money.of(minor, _parseCurrency(line['currency'], fallback: fallback));
}

/// Convertit une valeur en entier d'unités mineures **positif ou nul**.
///
/// Retourne `null` (coût invalide → bloque la validation) si la valeur est
/// absente, négative, flottante (partie fractionnaire non nulle) ou non
/// numérique. On ne tronque jamais un flottant.
int? _asNonNegativeMinor(Object? raw) {
  if (raw is int) return raw < 0 ? null : raw;
  if (raw is double) {
    if (raw.isNaN || raw.isInfinite) return null;
    if (raw < 0) return null;
    if (raw != raw.truncateToDouble()) return null; // flottant ⇒ rejeté
    return raw.toInt();
  }
  if (raw is String) {
    final parsed = int.tryParse(raw.trim()); // "12.5" ⇒ null
    if (parsed == null || parsed < 0) return null;
    return parsed;
  }
  return null;
}

/// Devise tolérante : code inconnu/absent ⇒ [fallback] (jamais d'exception).
Currency _parseCurrency(Object? raw, {Currency fallback = Currency.usd}) {
  if (raw is String) {
    final code = raw.trim().toUpperCase();
    for (final currency in Currency.values) {
      if (currencyCode(currency) == code) return currency;
    }
  }
  return fallback;
}

/// Convertit `num` ou chaîne numérique en `int`, sinon `null`.
int? _asInt(Object? raw) {
  if (raw is num) return raw.toInt();
  if (raw is String) return int.tryParse(raw.trim());
  return null;
}

/// Renvoie la valeur si c'est une `String`, sinon `null` (jamais de cast-crash).
String? _asString(Object? raw) => raw is String ? raw : null;

/// Première chaîne non vide d'une liste de candidats, sinon `null`.
String? _firstNonEmptyString(List<Object?> candidates) {
  for (final candidate in candidates) {
    if (candidate is String && candidate.trim().isNotEmpty) {
      return candidate.trim();
    }
  }
  return null;
}
