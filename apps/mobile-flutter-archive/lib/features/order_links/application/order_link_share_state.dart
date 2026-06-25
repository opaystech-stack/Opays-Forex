import '../domain/order_link.dart';

/// Phase courante du parcours « générer puis partager » un Lien_Commande.
///
/// Le parcours est volontairement linéaire et **en une seule action** côté UI
/// (R12.2) : une activation déclenche la création (`creating`) puis,
/// immédiatement et sans interaction supplémentaire, le Partage_WhatsApp
/// (`sharing`). Les branches d'échec ([createFailed], [shareFailed]) portent un
/// message **français** et autorisent une nouvelle tentative (R12.4).
enum OrderLinkSharePhase {
  /// Aucun partage en cours (état initial / après acquittement).
  idle,

  /// Création du Lien_Commande en cours (`POST /stores/order-links`).
  creating,

  /// Lien_Commande créé ; ouverture du Partage_WhatsApp en cours.
  sharing,

  /// Lien_Commande créé et partage WhatsApp déclenché avec succès.
  shared,

  /// La création du Lien_Commande a échoué côté Backend (R12.4) : message
  /// français affiché, nouvelle tentative possible.
  createFailed,

  /// La création a réussi mais l'ouverture de WhatsApp a échoué : message
  /// français affiché, nouvelle tentative de partage possible (sans recréer le
  /// lien — l'appel est idempotent et aucun état n'est perdu).
  shareFailed,
}

/// État immuable du partage d'un Lien_Commande (couche `application`).
///
/// Offline-first et sans logique réseau directe : les messages destinés à l'UI
/// sont toujours en **français**. Lorsqu'un échec survient, l'état conserve les
/// éléments nécessaires à la nouvelle tentative ([productId] pour recréer,
/// [creation] pour repartager) afin de satisfaire R12.4 sans perte d'état.
class OrderLinkShareState {
  const OrderLinkShareState({
    this.phase = OrderLinkSharePhase.idle,
    this.message,
    this.productId,
    this.creation,
  });

  /// État initial : aucun partage en cours.
  static const OrderLinkShareState initial = OrderLinkShareState();

  /// Phase courante du parcours générer/partager.
  final OrderLinkSharePhase phase;

  /// Message français destiné à l'UI (succès, échec de création/partage).
  /// `null` lorsqu'aucun message n'est à afficher.
  final String? message;

  /// Produit ciblé par la dernière tentative, conservé pour permettre la
  /// nouvelle tentative de création (R12.4).
  final String? productId;

  /// Lien_Commande créé avec succès lors de la tentative courante, conservé
  /// pour permettre une nouvelle tentative de partage sans recréer le lien.
  final OrderLinkCreation? creation;

  /// Vrai pendant la création ou l'ouverture de WhatsApp (UI : bouton occupé).
  bool get isBusy =>
      phase == OrderLinkSharePhase.creating ||
      phase == OrderLinkSharePhase.sharing;

  /// Vrai lorsqu'une nouvelle tentative est proposable (R12.4).
  bool get canRetry =>
      phase == OrderLinkSharePhase.createFailed ||
      phase == OrderLinkSharePhase.shareFailed;

  /// Vrai lorsque le partage a abouti.
  bool get isShared => phase == OrderLinkSharePhase.shared;

  OrderLinkShareState copyWith({
    OrderLinkSharePhase? phase,
    String? message,
    bool clearMessage = false,
    String? productId,
    OrderLinkCreation? creation,
    bool clearCreation = false,
  }) {
    return OrderLinkShareState(
      phase: phase ?? this.phase,
      message: clearMessage ? null : (message ?? this.message),
      productId: productId ?? this.productId,
      creation: clearCreation ? null : (creation ?? this.creation),
    );
  }

  @override
  String toString() =>
      'OrderLinkShareState(phase: $phase, productId: $productId, '
      'message: $message)';
}
