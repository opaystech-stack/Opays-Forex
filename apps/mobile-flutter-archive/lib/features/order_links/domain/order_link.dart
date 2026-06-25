// Modèles des Liens_Commande (miroir Dart du backend `order-links`).
//
// Le Backend reste la source de vérité : un Lien_Commande est un lien public
// partageable (ex. via WhatsApp) pour un produit du Tenant. Ces modèles
// immuables servent uniquement à l'affichage et au partage côté mobile.

/// Lien_Commande existant (miroir de `OrderLinkEntity` côté backend).
///
/// Valeur immuable retournée par `GET /stores/order-links` (R12.3). Le prix est
/// exprimé en unités mineures (`unitPriceMinor`) avec sa devise explicite, en
/// cohérence avec le reste du domaine monétaire de l'application.
class OrderLink {
  const OrderLink({
    required this.id,
    required this.productId,
    required this.productName,
    required this.unitPriceMinor,
    required this.currency,
    required this.active,
    this.createdAt,
  });

  factory OrderLink.fromJson(Map<String, dynamic> json) => OrderLink(
        id: json['id'] as String,
        productId: json['productId'] as String,
        productName: json['productName'] as String? ?? '',
        unitPriceMinor: (json['unitPriceMinor'] as num?)?.toInt() ?? 0,
        currency: json['currency'] as String? ?? 'USD',
        active: json['active'] as bool? ?? true,
        createdAt: _parseDate(json['createdAt']),
      );

  /// Identifiant stable du Lien_Commande (clé publique du lien).
  final String id;

  /// Produit ciblé par le lien.
  final String productId;

  /// Nom du produit figé à la création du lien.
  final String productName;

  /// Prix unitaire en unités mineures (centimes) au moment de la création.
  final int unitPriceMinor;

  /// Devise ISO du prix (ex. `USD`, `CDF`).
  final String currency;

  /// `true` tant que le lien reste commandable.
  final bool active;

  /// Date de création (UTC) si fournie par le Backend.
  final DateTime? createdAt;

  static DateTime? _parseDate(Object? raw) {
    if (raw is String && raw.isNotEmpty) {
      return DateTime.tryParse(raw)?.toUtc();
    }
    return null;
  }

  @override
  bool operator ==(Object other) => other is OrderLink && other.id == id;

  @override
  int get hashCode => id.hashCode;

  @override
  String toString() => 'OrderLink($id, $productName)';
}

/// Résultat de création d'un Lien_Commande via `POST /stores/order-links`
/// (R12.1) : identifiant du lien et URL publique partageable (R12.2).
class OrderLinkCreation {
  const OrderLinkCreation({required this.linkId, required this.url});

  factory OrderLinkCreation.fromJson(Map<String, dynamic> json) =>
      OrderLinkCreation(
        linkId: json['linkId'] as String,
        url: json['url'] as String,
      );

  /// Identifiant du Lien_Commande créé.
  final String linkId;

  /// URL publique à partager (déclencheur du Partage_WhatsApp, R12.2).
  final String url;

  @override
  bool operator ==(Object other) =>
      other is OrderLinkCreation && other.linkId == linkId && other.url == url;

  @override
  int get hashCode => Object.hash(linkId, url);

  @override
  String toString() => 'OrderLinkCreation($linkId, $url)';
}

/// Exception métier porteuse d'un message **français** prêt à afficher,
/// signalant l'échec de création/lecture d'un Lien_Commande (R12.4).
///
/// Elle n'est volontairement pas bloquante : la couche présentation l'affiche de
/// façon non destructive et propose une nouvelle tentative (l'appel est
/// idempotent côté client, aucun état local n'est altéré).
class OrderLinkException implements Exception {
  const OrderLinkException(this.message);

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  @override
  String toString() => 'OrderLinkException($message)';
}
