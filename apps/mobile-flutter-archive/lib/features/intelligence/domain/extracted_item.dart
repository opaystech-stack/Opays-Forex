import 'package:freezed_annotation/freezed_annotation.dart';

import '../../../domain/money.dart';

part 'extracted_item.freezed.dart';

/// ExtractedItem — Article_Extrait immuable issu du Service_OCR (R10.3, R11.1).
///
/// Une ligne extraite d'une facture d'achat : un libellé, une quantité et un
/// prix d'achat unitaire optionnel exprimé en [Money] (entier d'unités mineures
/// + devise, R11.6). `unitCost` est **nullable** : une ligne dont le coût n'a pas
/// pu être lu reste valide mais bloquera la validation tant qu'un coût n'est pas
/// saisi (R11.4). `matchedProductId` rattache l'article à un produit existant du
/// Catalogue lorsqu'un Fuzzy_Match est accepté (R11.3) ; `null` = non rattaché.
///
/// Désérialisation robuste : [ExtractedItem.fromJson] ne lève jamais sur des
/// champs absents ou mal typés (contenu OCR/Backend non fiable). Les montants
/// sont toujours des entiers d'unités mineures, jamais des flottants (R18.3).
@freezed
class ExtractedItem with _$ExtractedItem {
  @Assert('quantity >= 0', 'quantity ne peut pas être négative')
  const factory ExtractedItem({
    /// Libellé du produit extrait (nettoyé des espaces superflus).
    required String label,

    /// Quantité extraite (entière, jamais négative).
    required int quantity,

    /// Prix d'achat unitaire en [Money], ou `null` si non extrait (R11.4).
    Money? unitCost,

    /// Identifiant du produit rattaché via Fuzzy_Match, ou `null` (R11.3).
    String? matchedProductId,
  }) = _ExtractedItem;

  const ExtractedItem._();

  /// Construit un [ExtractedItem] depuis un JSON Backend/OCR de façon tolérante.
  ///
  /// Contrat de champs : `label`, `quantity`, `unitCostMinor` (nullable) +
  /// `currency`, `productId` (ou `matchedProductId`). Aucun champ n'est requis ;
  /// les valeurs absentes ou mal typées retombent sur des valeurs sûres.
  factory ExtractedItem.fromJson(Map<String, dynamic> json) {
    return ExtractedItem(
      label: _asString(json['label'])?.trim() ?? '',
      quantity: _safeQuantity(json['quantity']),
      unitCost: _parseUnitCost(json),
      matchedProductId: _firstNonEmptyString([
        json['matchedProductId'],
        json['productId'],
      ]),
    );
  }

  /// `true` si un coût unitaire valide est renseigné (pré-requis de validation,
  /// R11.4).
  bool get hasUnitCost => unitCost != null;

  /// Sérialise vers le contrat Backend (`unitCostMinor` + `currency`).
  Map<String, dynamic> toJson() => <String, dynamic>{
        'label': label,
        'quantity': quantity,
        'unitCostMinor': unitCost?.amountMinor,
        'currency': unitCost == null ? null : currencyCode(unitCost!.currency),
        'productId': matchedProductId,
      };
}

/// Quantité tolérante : accepte `num` ou chaîne numérique, borne à `>= 0`.
int _safeQuantity(Object? raw) {
  final value = _asInt(raw) ?? 0;
  return value < 0 ? 0 : value;
}

/// Construit le [Money] du coût unitaire si `unitCostMinor` est présent.
/// Retourne `null` (coût absent) si le montant est absent ou illisible.
Money? _parseUnitCost(Map<String, dynamic> json) {
  final minor = _asInt(json['unitCostMinor']);
  if (minor == null) return null;
  return Money.of(minor, _parseCurrency(json['currency']));
}

/// Devise tolérante : code inconnu/absent ⇒ USD par défaut (jamais d'exception).
Currency _parseCurrency(Object? raw) {
  if (raw is String) {
    final code = raw.trim().toUpperCase();
    for (final currency in Currency.values) {
      if (currencyCode(currency) == code) return currency;
    }
  }
  return Currency.usd;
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
