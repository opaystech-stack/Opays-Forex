import '../../../domain/entities/stock_movement.dart';

/// Ligne d'un décrément de stock : un produit et la quantité vendue.
///
/// `quantity` doit être strictement positive (une vente cède au moins une unité).
/// `movementId`, s'il est fourni, est réutilisé comme identifiant du
/// [StockMovement] généré (idempotence côté File_Sync) ; sinon un identifiant
/// déterministe est dérivé de `saleId` + `productId`.
class StockDecrementLine {
  const StockDecrementLine({
    required this.productId,
    required this.quantity,
    this.movementId,
  });

  final String productId;
  final int quantity;
  final String? movementId;
}

/// Signalement (NON bloquant) d'un stock insuffisant pour un produit vendu.
///
/// Matérialise R10.5 : l'avertissement informe le Commercant mais n'empêche
/// jamais l'enregistrement de la Vente. `available` est la quantité connue AVANT
/// décrément ; `shortfall` est le déficit (`requested - available`, toujours > 0).
class StockShortage {
  const StockShortage({
    required this.productId,
    required this.requested,
    required this.available,
  });

  final String productId;
  final int requested;
  final int available;

  /// Déficit constaté (quantité manquante), toujours strictement positif.
  int get shortfall => requested - available;

  @override
  bool operator ==(Object other) =>
      other is StockShortage &&
      other.productId == productId &&
      other.requested == requested &&
      other.available == available;

  @override
  int get hashCode => Object.hash(productId, requested, available);

  @override
  String toString() =>
      'StockShortage(productId: $productId, requested: $requested, available: $available)';
}

/// Résultat immuable de l'application d'un décrément de stock.
///
/// - `updatedQuantities` : quantités en stock APRÈS décrément (peuvent devenir
///   négatives en cas de survente, afin de refléter exactement le décrément —
///   R10.2 : « décrémenter de la quantité vendue », sans plafonnement).
/// - `movements` : mouvements de stock `outbound` générés (un par ligne).
/// - `shortages` : avertissements de stock insuffisant (vide si tout est couvert).
class StockDecrementResult {
  const StockDecrementResult({
    required this.updatedQuantities,
    required this.movements,
    required this.shortages,
  });

  final Map<String, int> updatedQuantities;
  final List<StockMovement> movements;
  final List<StockShortage> shortages;

  /// Vrai si au moins un produit était en stock insuffisant (avertissement à
  /// afficher). N'empêche jamais l'enregistrement de la Vente (R10.5).
  bool get hasShortage => shortages.isNotEmpty;
}

/// StockService — logique pure de décrément de stock (couche `domain`).
///
/// Métier critique : explicite, testé, jamais délégué à l'IA. Aucune dépendance
/// Drift / UI / réseau.
///
/// Règles couvertes :
/// - Décrémente immédiatement la quantité de chaque produit vendu de la quantité
///   vendue (R10.2). Le décrément est appliqué même lorsque le stock est
///   insuffisant : la quantité résultante peut devenir négative pour refléter la
///   survente sans masquer la réalité.
/// - Signale un stock insuffisant via un [StockShortage] SANS jamais bloquer
///   l'opération (R10.5) : le Commercant reste libre de poursuivre la Vente.
class StockService {
  const StockService._();

  /// Décrémente une quantité en stock de la quantité vendue.
  ///
  /// `soldQuantity` doit être strictement positive. Le résultat peut être
  /// négatif en cas de survente (R10.2 : décrément exact, sans plafonnement).
  static int decrement(int currentQuantity, int soldQuantity) {
    if (soldQuantity <= 0) {
      throw ArgumentError('La quantité vendue doit être strictement positive');
    }
    return currentQuantity - soldQuantity;
  }

  /// Indique si le stock disponible est insuffisant pour la quantité vendue
  /// (R10.5). Avertissement uniquement : ne bloque pas la Vente.
  static bool isInsufficient(int currentQuantity, int soldQuantity) {
    return soldQuantity > currentQuantity;
  }

  /// Applique le décrément de toutes les lignes d'une vente.
  ///
  /// Pour chaque ligne, décrémente la quantité connue (0 par défaut si le produit
  /// est absent de `currentQuantities`), génère un [StockMovement] `outbound`, et
  /// ajoute un [StockShortage] si le stock était insuffisant. Le décrément est
  /// toujours appliqué et un mouvement toujours produit, y compris en cas de
  /// stock insuffisant (R10.2, R10.5) — la décision de poursuivre revient à l'UI.
  ///
  /// Plusieurs lignes portant le même `productId` sont cumulées dans l'ordre.
  static StockDecrementResult applyDecrement({
    required Map<String, int> currentQuantities,
    required List<StockDecrementLine> lines,
    required DateTime now,
    String? saleId,
  }) {
    if (lines.isEmpty) {
      throw ArgumentError('Le décrément doit porter sur au moins une ligne');
    }

    final updated = Map<String, int>.from(currentQuantities);
    final movements = <StockMovement>[];
    final shortages = <StockShortage>[];

    for (final line in lines) {
      if (line.quantity <= 0) {
        throw ArgumentError(
          "La quantité d'une ligne doit être strictement positive",
        );
      }

      final available = updated[line.productId] ?? 0;

      if (isInsufficient(available, line.quantity)) {
        shortages.add(
          StockShortage(
            productId: line.productId,
            requested: line.quantity,
            available: available,
          ),
        );
      }

      updated[line.productId] = decrement(available, line.quantity);

      movements.add(
        StockMovement(
          id: line.movementId ?? _defaultMovementId(saleId, line.productId),
          productId: line.productId,
          type: StockMovementType.outbound,
          quantity: line.quantity,
          createdAt: now,
          saleId: saleId,
        ),
      );
    }

    return StockDecrementResult(
      updatedQuantities: updated,
      movements: movements,
      shortages: shortages,
    );
  }

  static String _defaultMovementId(String? saleId, String productId) {
    return 'mv-${saleId ?? 'na'}-$productId';
  }
}
