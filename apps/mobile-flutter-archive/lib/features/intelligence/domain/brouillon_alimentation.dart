import 'package:freezed_annotation/freezed_annotation.dart';

import 'extracted_item.dart';

part 'brouillon_alimentation.freezed.dart';

/// Origine d'un [BrouillonAlimentation] : import/photo mobile ou WhatsApp entrant.
enum StockFeedSource { mobile, whatsapp }

/// BrouillonAlimentation — Brouillon_Alimentation immuable et révisable (R10.3).
///
/// Ensemble d'[ExtractedItem] rattaché à une Boutique (`storeId`) avant
/// validation en `Mouvement_Stock_IN`. Construit à partir d'une extraction OCR
/// (photo/import mobile) ou d'une image WhatsApp entrante.
///
/// Désérialisation robuste : [BrouillonAlimentation.fromJson] tolère les champs
/// absents/mal typés et ignore silencieusement les lignes illisibles.
@freezed
class BrouillonAlimentation with _$BrouillonAlimentation {
  const factory BrouillonAlimentation({
    /// Identifiant du brouillon.
    required String id,

    /// Boutique_Active de destination des mouvements de stock.
    required String storeId,

    /// Articles extraits, dans l'ordre d'extraction.
    @Default(<ExtractedItem>[]) List<ExtractedItem> items,

    /// Origine du brouillon (mobile ou WhatsApp).
    @Default(StockFeedSource.mobile) StockFeedSource source,
  }) = _BrouillonAlimentation;

  const BrouillonAlimentation._();

  /// Construit un [BrouillonAlimentation] depuis un JSON Backend de façon
  /// tolérante (aucun champ requis, lignes illisibles ignorées).
  factory BrouillonAlimentation.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List<dynamic>?) ?? const <dynamic>[];
    return BrouillonAlimentation(
      id: _asString(json['id'])?.trim() ?? '',
      storeId: _asString(json['storeId'])?.trim() ?? '',
      source: _parseSource(json['source']),
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(ExtractedItem.fromJson)
          .toList(growable: false),
    );
  }

  /// `true` si tous les articles portent un coût unitaire valide : condition
  /// nécessaire pour valider le brouillon en mouvements de stock (R11.4).
  bool get isReadyForValidation =>
      items.isNotEmpty && items.every((item) => item.hasUnitCost);

  /// Articles dont le coût unitaire manque encore (bloquant pour la validation).
  List<ExtractedItem> get itemsMissingCost =>
      items.where((item) => !item.hasUnitCost).toList(growable: false);

  /// Sérialise vers le contrat Backend.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'storeId': storeId,
        'source': source.name,
        'items': items.map((item) => item.toJson()).toList(growable: false),
      };
}

/// Source tolérante : valeur inconnue/absente ⇒ `mobile` par défaut.
StockFeedSource _parseSource(Object? raw) {
  if (raw is String) {
    switch (raw.trim().toLowerCase()) {
      case 'whatsapp':
        return StockFeedSource.whatsapp;
      case 'mobile':
        return StockFeedSource.mobile;
    }
  }
  return StockFeedSource.mobile;
}

/// Renvoie la valeur si c'est une `String`, sinon `null` (jamais de cast-crash).
String? _asString(Object? raw) => raw is String ? raw : null;
