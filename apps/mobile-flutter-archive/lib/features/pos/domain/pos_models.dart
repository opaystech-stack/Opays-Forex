import '../../../domain/money.dart';

/// Produit du catalogue local (source de vérité offline-first).
class PosProduct {
  const PosProduct({
    required this.id,
    required this.name,
    required this.unitPriceMinor,
    required this.currency,
  });

  final String id;
  final String name;
  final int unitPriceMinor;
  final Currency currency;
}

/// État immuable de l'écran de caisse (POS).
class PosState {
  const PosState({
    required this.catalog,
    required this.cart,
    required this.pendingCount,
    this.lastSaleTotalMinor,
    this.syncMessage,
  });

  /// Catalogue disponible (chargé localement, fonctionne hors ligne).
  final List<PosProduct> catalog;

  /// Panier courant : identifiant produit → quantité.
  final Map<String, int> cart;

  /// Nombre de modifications locales en attente de synchronisation.
  final int pendingCount;

  /// Total de la dernière vente enregistrée (pour la confirmation), en unités mineures.
  final int? lastSaleTotalMinor;

  /// Message de statut de synchronisation (null si aucun).
  final String? syncMessage;

  bool get cartIsEmpty => cart.isEmpty;

  PosState copyWith({
    List<PosProduct>? catalog,
    Map<String, int>? cart,
    int? pendingCount,
    int? lastSaleTotalMinor,
    String? syncMessage,
    bool clearLastSale = false,
    bool clearSyncMessage = false,
  }) {
    return PosState(
      catalog: catalog ?? this.catalog,
      cart: cart ?? this.cart,
      pendingCount: pendingCount ?? this.pendingCount,
      lastSaleTotalMinor:
          clearLastSale ? null : (lastSaleTotalMinor ?? this.lastSaleTotalMinor),
      syncMessage: clearSyncMessage ? null : (syncMessage ?? this.syncMessage),
    );
  }
}
