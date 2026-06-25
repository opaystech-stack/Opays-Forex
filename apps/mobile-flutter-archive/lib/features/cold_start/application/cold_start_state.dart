import '../data/catalog_repository.dart';

/// Phase courante du parcours d'amorçage du stock « cold start ».
///
/// Le parcours est volontairement linéaire et offline-first : choix de la
/// source → extraction → révision → confirmation, avec des branches dédiées
/// pour l'absence de réseau (R5.4/R5.5), l'extraction vide (R4.5) et le saut
/// d'étape (R5.6).
enum ColdStartPhase {
  /// État initial : le Commercant choisit la source (fichier Excel/PDF ou photo)
  /// ou décide d'ignorer l'amorçage (R4.1, R5.1, R5.6).
  choosingSource,

  /// Extraction OCR en cours côté Service_OCR (le Commercant a explicitement
  /// fourni un document/photo → consentement au traitement).
  extracting,

  /// Liste de produits extraits affichée pour révision avant ajout au Catalogue
  /// (R4.3, R5.3).
  review,

  /// Aucun produit extrait : message invitant à réessayer ou saisir manuellement
  /// (R4.5).
  empty,

  /// Hors réseau : la demande d'extraction est mise en attente et le Commercant
  /// est informé qu'elle sera traitée au retour du réseau (R5.4).
  queuedOffline,

  /// Le Commercant a choisi de terminer l'Onboarding sans amorcer le stock
  /// (R5.6) ; des produits pourront être ajoutés ultérieurement.
  skipped,

  /// Échec d'extraction non lié au réseau : message français invitant à
  /// réessayer ou à saisir manuellement.
  error,

  /// Produits révisés confirmés et ajoutés au Catalogue local + File_Sync (R4.4).
  confirmed,
}

/// État immuable du parcours cold-start (couche `application`).
///
/// Purement réactif et offline-first : aucun champ ne porte de logique réseau.
/// Les messages destinés à l'UI sont toujours en français. La liste
/// [reviewedProducts] est éditable en amont de la confirmation (le contrôleur
/// remplace les entrées), puis transmise telle quelle au [CatalogRepository].
class ColdStartState {
  const ColdStartState({
    this.phase = ColdStartPhase.choosingSource,
    this.reviewedProducts = const <ReviewedProduct>[],
    this.currency = 'USD',
    this.message,
    this.pendingExtraction = false,
    this.notifyReady = false,
    this.confirmedIds = const <String>[],
  });

  /// État initial du parcours : choix de la source.
  static const ColdStartState initial = ColdStartState();

  /// Phase courante du parcours.
  final ColdStartPhase phase;

  /// Produits extraits à réviser puis confirmer (R4.3, R5.3).
  final List<ReviewedProduct> reviewedProducts;

  /// Devise des montants extraits (issue du résultat OCR).
  final String currency;

  /// Message français destiné à l'UI (information offline, extraction vide,
  /// erreur). `null` lorsqu'aucun message n'est à afficher.
  final String? message;

  /// `true` lorsqu'une demande d'extraction est en attente du retour réseau
  /// (R5.4) : la couche de câblage la rejoue via `retryPendingExtraction` à la
  /// détection réseau.
  final bool pendingExtraction;

  /// `true` lorsqu'une demande d'extraction préalablement mise en attente a été
  /// traitée avec succès au retour du réseau et que la liste est prête à être
  /// révisée (R5.5). L'UI affiche la notification puis appelle
  /// `acknowledgeReady`.
  final bool notifyReady;

  /// Identifiants des produits ajoutés au Catalogue après confirmation (R4.4).
  final List<String> confirmedIds;

  /// Vrai lorsqu'au moins un produit est disponible pour révision.
  bool get hasProducts => reviewedProducts.isNotEmpty;

  /// Vrai lorsque la confirmation est possible (au moins un produit révisé).
  bool get canConfirm =>
      phase == ColdStartPhase.review && reviewedProducts.isNotEmpty;

  ColdStartState copyWith({
    ColdStartPhase? phase,
    List<ReviewedProduct>? reviewedProducts,
    String? currency,
    String? message,
    bool clearMessage = false,
    bool? pendingExtraction,
    bool? notifyReady,
    List<String>? confirmedIds,
  }) {
    return ColdStartState(
      phase: phase ?? this.phase,
      reviewedProducts: reviewedProducts ?? this.reviewedProducts,
      currency: currency ?? this.currency,
      message: clearMessage ? null : (message ?? this.message),
      pendingExtraction: pendingExtraction ?? this.pendingExtraction,
      notifyReady: notifyReady ?? this.notifyReady,
      confirmedIds: confirmedIds ?? this.confirmedIds,
    );
  }

  @override
  String toString() =>
      'ColdStartState(phase: $phase, products: ${reviewedProducts.length}, '
      'pendingExtraction: $pendingExtraction, notifyReady: $notifyReady)';
}
