import 'dart:convert';

import 'package:drift/drift.dart';

/// Convertisseurs Drift robustes pour les colonnes JSON du Stockage_Local.
///
/// Le format de stockage reste **du texte JSON** (cohérent avec les colonnes
/// JSON existantes — `prefsJson`, `payloadJson`), mais le (dé)sérialisation
/// passe par des [TypeConverter] typés qui **valident la forme** et
/// **échouent en douceur** (« fail safe ») : aucune exception ni cast non
/// vérifié ne remonte jusqu'à l'appelant. Une entrée corrompue ou mal typée est
/// ignorée plutôt que de planter la lecture du Stockage_Local.

/// Représentation de persistance d'un Article_Extrait d'un Brouillon_Alimentation.
///
/// C'est une valeur de la couche `data` (db) — distincte des modèles de domaine
/// Freezed (`ExtractedItem`, créés ultérieurement). Le coût unitaire est un
/// entier d'unités mineures (`Money`), jamais un flottant.
class StockFeedDraftItem {
  const StockFeedDraftItem({
    required this.label,
    required this.quantity,
    required this.currency,
    this.unitCostMinor,
    this.productId,
  });

  /// Libellé de l'article tel qu'extrait/édité.
  final String label;

  /// Quantité entrée en stock (entier).
  final int quantity;

  /// Code devise du coût unitaire (associé à `unitCostMinor`).
  final String currency;

  /// Coût d'achat unitaire en entier d'unités mineures (`Money`). `null` tant
  /// qu'il n'est pas renseigné (la validation métier est faite plus haut).
  final int? unitCostMinor;

  /// Produit du Catalogue rattaché via Fuzzy_Match, le cas échéant.
  final String? productId;

  /// Sérialise l'article en map JSON minimale (sans clé nulle superflue).
  Map<String, Object?> toJson() => <String, Object?>{
        'label': label,
        'quantity': quantity,
        'currency': currency,
        if (unitCostMinor != null) 'unitCostMinor': unitCostMinor,
        if (productId != null) 'productId': productId,
      };

  /// Construit un article depuis une valeur JSON arbitraire en validant la
  /// forme. Retourne `null` si la forme minimale (un `label` non vide) n'est
  /// pas respectée : l'appelant ignore alors l'entrée plutôt que de planter.
  static StockFeedDraftItem? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final label = _asNonEmptyString(raw['label']);
    if (label == null) return null;
    return StockFeedDraftItem(
      label: label,
      quantity: _asInt(raw['quantity']) ?? 0,
      currency: _asNonEmptyString(raw['currency']) ?? 'USD',
      unitCostMinor: _asInt(raw['unitCostMinor']),
      productId: _asNonEmptyString(raw['productId']),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StockFeedDraftItem &&
          other.label == label &&
          other.quantity == quantity &&
          other.currency == currency &&
          other.unitCostMinor == unitCostMinor &&
          other.productId == productId;

  @override
  int get hashCode =>
      Object.hash(label, quantity, currency, unitCostMinor, productId);
}

/// Convertit `itemsJson` ⇄ `List<StockFeedDraftItem>` de façon robuste.
class StockFeedItemsConverter
    extends TypeConverter<List<StockFeedDraftItem>, String> {
  const StockFeedItemsConverter();

  @override
  List<StockFeedDraftItem> fromSql(String fromDb) {
    if (fromDb.trim().isEmpty) return const <StockFeedDraftItem>[];
    Object? decoded;
    try {
      decoded = jsonDecode(fromDb);
    } catch (_) {
      // JSON invalide : on ne bloque jamais la relecture du Stockage_Local.
      return const <StockFeedDraftItem>[];
    }
    if (decoded is! List) return const <StockFeedDraftItem>[];
    final items = <StockFeedDraftItem>[];
    for (final entry in decoded) {
      final item = StockFeedDraftItem.tryParse(entry);
      if (item != null) items.add(item);
    }
    return List<StockFeedDraftItem>.unmodifiable(items);
  }

  @override
  String toSql(List<StockFeedDraftItem> value) =>
      jsonEncode(value.map((item) => item.toJson()).toList());
}

/// Convertit `documentRefsJson` ⇄ `List<String>` (références de documents)
/// de façon robuste : seules les chaînes non vides sont conservées.
class DocumentRefsConverter extends TypeConverter<List<String>, String> {
  const DocumentRefsConverter();

  @override
  List<String> fromSql(String fromDb) {
    if (fromDb.trim().isEmpty) return const <String>[];
    Object? decoded;
    try {
      decoded = jsonDecode(fromDb);
    } catch (_) {
      return const <String>[];
    }
    if (decoded is! List) return const <String>[];
    final refs = <String>[];
    for (final entry in decoded) {
      if (entry is String && entry.isNotEmpty) refs.add(entry);
    }
    return List<String>.unmodifiable(refs);
  }

  @override
  String toSql(List<String> value) =>
      jsonEncode(value.where((ref) => ref.isNotEmpty).toList());
}

// --- Helpers de coercition sûrs (aucun cast non vérifié). ---

String? _asNonEmptyString(Object? value) {
  if (value is String) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : value;
  }
  return null;
}

int? _asInt(Object? value) {
  if (value is int) return value;
  if (value is double && value == value.roundToDouble()) return value.toInt();
  if (value is String) return int.tryParse(value.trim());
  return null;
}
