import 'package:freezed_annotation/freezed_annotation.dart';

part 'cart_line.freezed.dart';

/// CartLine — Ligne immuable d'un panier de vente (avant calcul des totaux).
///
/// Invariants :
/// - `quantity > 0` : une ligne porte toujours au moins une unité.
/// - `unitPriceMinor >= 0` : prix unitaire en entier (`*Minor`), jamais négatif.
///
/// La devise n'est pas portée par la ligne : elle est définie une seule fois
/// au niveau du `SaleDraft` afin d'éviter toute incohérence de devise.
@freezed
class CartLine with _$CartLine {
  @Assert('quantity > 0', 'quantity doit être strictement positive')
  @Assert('unitPriceMinor >= 0', 'unitPriceMinor doit être positif ou nul')
  const factory CartLine({
    required String productId,
    required String name,
    required int unitPriceMinor,
    required int quantity,
  }) = _CartLine;
}
