import 'package:freezed_annotation/freezed_annotation.dart';

import '../money.dart';
import 'stock_movement.dart';

part 'sale_result.freezed.dart';

/// SaleResult — résultat immuable d'une vente **confirmée et persistée**.
///
/// Contrairement au `SaleDraft` (brouillon non persisté), un `SaleResult` est le
/// produit du franchissement du portail de confirmation : il porte l'identifiant
/// de vente (`saleId`) attribué lors de l'écriture locale et les mouvements de
/// stock générés (décrément immédiat, R10.3).
///
/// Invariants : tous les montants sont des entiers (`*Minor`) positifs ou nuls,
/// avec devise explicite.
@freezed
class SaleResult with _$SaleResult {
  @Assert('subtotalMinor >= 0', 'subtotalMinor doit être positif ou nul')
  @Assert('discountMinor >= 0', 'discountMinor doit être positif ou nul')
  @Assert('totalMinor >= 0', 'totalMinor doit être positif ou nul')
  const factory SaleResult({
    required String saleId,
    required Currency currency,
    required int subtotalMinor,
    required int discountMinor,
    required int totalMinor,
    @Default(<StockMovement>[]) List<StockMovement> movements,
  }) = _SaleResult;
}
