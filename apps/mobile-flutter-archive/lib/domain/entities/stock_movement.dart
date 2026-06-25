import 'package:freezed_annotation/freezed_annotation.dart';

part 'stock_movement.freezed.dart';

/// Sens d'un mouvement de stock (miroir du backend : IN | OUT | ADJUSTMENT).
enum StockMovementType { inbound, outbound, adjustment }

/// StockMovement — mouvement de stock immuable (value object domain pur).
///
/// Produit lors de la confirmation d'une vente (sortie `outbound`) ou d'un
/// réapprovisionnement / ajustement. Porté par `SaleResult` afin de matérialiser
/// le décrément immédiat du stock local (R10.3).
///
/// Invariant : `quantity > 0` — la quantité est toujours positive, le sens étant
/// porté par `type`.
@freezed
class StockMovement with _$StockMovement {
  @Assert('quantity > 0', 'quantity doit être strictement positive')
  const factory StockMovement({
    required String id,
    required String productId,
    required StockMovementType type,
    required int quantity,
    required DateTime createdAt,
    String? saleId,
  }) = _StockMovement;
}
