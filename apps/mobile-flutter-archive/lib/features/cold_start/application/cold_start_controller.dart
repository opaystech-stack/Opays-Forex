import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../admin/stores/application/store_selector_controller.dart';
import '../data/catalog_repository.dart';
import '../data/ocr_service.dart';
import 'cold_start_state.dart';

/// Source d'amorçage choisie par le Commercant, mémorisée afin de pouvoir
/// rejouer une extraction mise en attente hors réseau (R5.4 → R5.5) en
/// réutilisant le bon point d'entrée du Service_OCR (fichier vs photo).
enum ColdStartSource { file, photo }

/// ColdStartController — orchestration du parcours d'amorçage du stock
/// « cold start » (couche `application`).
///
/// ## Rôle
/// Séquence le parcours offline-first d'amorçage du Catalogue à partir d'un
/// import de fichier (Excel/PDF, R4.1) ou d'une photo de facture (R5.1) :
///
/// 1. **Extraction** — délègue au [OcrService] (`extractFromFile` /
///    `extractFromPhoto`), abstraction interchangeable (R4.2, R5.2).
/// 2. **Révision** — expose la liste extraite pour édition/suppression avant
///    ajout au Catalogue (R4.3, R5.3).
/// 3. **Confirmation** — délègue au [CatalogRepository] qui insère localement et
///    enfile la File_Sync (R4.4).
///
/// ## Offline-first (R5.4, R5.5)
/// Lorsqu'aucun réseau n'est disponible au moment de l'extraction, le
/// [OcrService] signale l'indisponibilité ([OcrException.isOffline]). Le
/// contrôleur ne présente alors **aucune erreur bloquante** : il met la demande
/// d'extraction en attente (mémorisée dans l'état de la session d'onboarding) et
/// informe le Commercant en français que l'extraction sera faite au retour du
/// réseau (R5.4). À la détection réseau, la couche de câblage rejoue
/// [retryPendingExtraction] ; en cas de succès, le Commercant est notifié que la
/// liste est prête à être révisée (R5.5).
///
/// ## Extraction vide (R4.5) & saut d'étape (R5.6)
/// Une extraction sans produit conduit à un message français invitant à
/// réessayer ou à saisir manuellement (R4.5). Le Commercant peut à tout moment
/// ignorer l'amorçage et terminer l'Onboarding via [skip] (R5.6).
class ColdStartController extends StateNotifier<ColdStartState> {
  ColdStartController({
    required OcrService ocr,
    required CatalogRepository catalog,
    required String Function() activeStoreId,
  })  : _ocr = ocr,
        _catalog = catalog,
        _activeStoreId = activeStoreId,
        super(ColdStartState.initial);

  final OcrService _ocr;
  final CatalogRepository _catalog;
  final String Function() _activeStoreId;

  /// Document/photo de l'extraction mise en attente hors réseau, rejouée par
  /// [retryPendingExtraction] au retour du réseau (R5.4 → R5.5).
  OcrUpload? _pendingUpload;
  ColdStartSource? _pendingSource;

  static const String _offlineMessage =
      "Pas de connexion : l'extraction sera effectuée dès le retour du réseau.";
  static const String _emptyMessage =
      "Aucun produit n'a pu être extrait. Réessayez avec un autre fichier ou "
      'saisissez les produits manuellement.';
  static const String _errorMessage =
      "L'extraction a échoué. Réessayez ou saisissez les produits manuellement.";

  /// Lance l'extraction des produits depuis un fichier importé (Excel/PDF)
  /// (R4.1, R4.2).
  Future<void> importFile(OcrUpload file) =>
      _extract(file, ColdStartSource.file);

  /// Lance l'extraction des produits depuis une photo de facture fournisseur
  /// (R5.1, R5.2).
  Future<void> importPhoto(OcrUpload image) =>
      _extract(image, ColdStartSource.photo);

  /// Rejoue l'extraction mise en attente hors réseau, à appeler au retour du
  /// réseau (R5.5). No-op s'il n'y a aucune demande en attente.
  Future<void> retryPendingExtraction() async {
    final upload = _pendingUpload;
    final source = _pendingSource;
    if (upload == null || source == null) return;
    await _extract(upload, source, isRetry: true);
  }

  /// Cœur du parcours d'extraction, partagé par les trois points d'entrée.
  Future<void> _extract(
    OcrUpload upload,
    ColdStartSource source, {
    bool isRetry = false,
  }) async {
    state = state.copyWith(
      phase: ColdStartPhase.extracting,
      clearMessage: true,
    );

    try {
      final result = source == ColdStartSource.file
          ? await _ocr.extractFromFile(upload)
          : await _ocr.extractFromPhoto(upload);

      // Extraction aboutie → la demande en attente (le cas échéant) est purgée.
      _clearPending();

      if (result.isEmpty) {
        state = state.copyWith(
          phase: ColdStartPhase.empty,
          reviewedProducts: const <ReviewedProduct>[],
          message: _emptyMessage,
        );
        return;
      }

      final products = result.lines
          .map(
            (line) =>
                ReviewedProduct.fromOcrLine(line, currency: result.currency),
          )
          .toList(growable: false);

      state = state.copyWith(
        phase: ColdStartPhase.review,
        reviewedProducts: products,
        currency: result.currency,
        clearMessage: true,
        // R5.5 : si on rejoue une demande mise en attente, notifier que la
        // liste extraite est prête à être révisée.
        notifyReady: isRetry,
      );
    } on OcrException catch (e) {
      if (e.isOffline) {
        // R5.4 : mettre la demande en attente et informer sans bloquer.
        _pendingUpload = upload;
        _pendingSource = source;
        state = state.copyWith(
          phase: ColdStartPhase.queuedOffline,
          pendingExtraction: true,
          message: _offlineMessage,
        );
        return;
      }
      // Échec non réseau → message français, aucune perte de la file éventuelle.
      state = state.copyWith(
        phase: ColdStartPhase.error,
        message: e.message.isNotEmpty ? e.message : _errorMessage,
      );
    }
  }

  /// Édite le libellé d'un produit en cours de révision.
  void editName(int index, String name) =>
      _replaceProduct(index, (p) => p.copyWith(name: name));

  /// Édite le prix de vente (plus petite unité monétaire) d'un produit en
  /// révision.
  void editPrice(int index, int sellingPriceMinor) => _replaceProduct(
        index,
        (p) => p.copyWith(sellingPriceMinor: sellingPriceMinor),
      );

  /// Retire un produit douteux de la liste à réviser avant confirmation.
  void removeProduct(int index) {
    if (state.phase != ColdStartPhase.review) return;
    if (index < 0 || index >= state.reviewedProducts.length) return;
    final updated = List<ReviewedProduct>.of(state.reviewedProducts)
      ..removeAt(index);
    state = state.copyWith(
      reviewedProducts: updated,
      // Si la révision se vide entièrement, revenir au choix de source.
      phase: updated.isEmpty ? ColdStartPhase.empty : ColdStartPhase.review,
      message: updated.isEmpty ? _emptyMessage : null,
      clearMessage: updated.isNotEmpty,
    );
  }

  void _replaceProduct(
    int index,
    ReviewedProduct Function(ReviewedProduct) transform,
  ) {
    if (state.phase != ColdStartPhase.review) return;
    if (index < 0 || index >= state.reviewedProducts.length) return;
    final updated = List<ReviewedProduct>.of(state.reviewedProducts);
    updated[index] = transform(updated[index]);
    state = state.copyWith(reviewedProducts: updated);
  }

  /// Confirme la liste révisée : ajoute les produits au Catalogue local et crée
  /// les entrées File_Sync correspondantes (R4.4). No-op si rien à confirmer.
  ///
  /// Les produits sont rattachés à la Boutique_Active courante (isolation
  /// multi-boutique) ; l'attribution au Tenant est garantie côté Backend via le
  /// JWT joint à la synchronisation.
  Future<List<String>> confirm() async {
    if (!state.canConfirm) return const <String>[];
    final ids = await _catalog.confirmProducts(
      state.reviewedProducts,
      storeId: _activeStoreId(),
    );
    state = state.copyWith(
      phase: ColdStartPhase.confirmed,
      confirmedIds: ids,
      clearMessage: true,
    );
    return ids;
  }

  /// Termine l'Onboarding sans amorcer le stock (R5.6). Toute demande
  /// d'extraction en attente est abandonnée.
  void skip() {
    _clearPending();
    state = state.copyWith(
      phase: ColdStartPhase.skipped,
      reviewedProducts: const <ReviewedProduct>[],
      pendingExtraction: false,
      notifyReady: false,
      clearMessage: true,
    );
  }

  /// Accuse réception de la notification « liste prête » (R5.5) après un retour
  /// réseau, afin que l'UI ne la réaffiche pas.
  void acknowledgeReady() {
    if (!state.notifyReady) return;
    state = state.copyWith(notifyReady: false);
  }

  /// Réinitialise le parcours au choix de la source (ex. après un message
  /// d'extraction vide pour réessayer).
  void reset() {
    _clearPending();
    state = ColdStartState.initial;
  }

  void _clearPending() {
    _pendingUpload = null;
    _pendingSource = null;
  }
}

/// Provider du contrôleur d'amorçage du stock « cold start ».
///
/// Réutilise l'abstraction [OcrService] (interchangeable) et le
/// [CatalogRepository] offline-first. La Boutique_Active est lue paresseusement
/// au moment de la confirmation (`ref.read`) afin de ne pas recréer le
/// contrôleur — et perdre la révision en cours — lors d'une bascule de Boutique.
final coldStartControllerProvider =
    StateNotifierProvider<ColdStartController, ColdStartState>((ref) {
  return ColdStartController(
    ocr: ref.watch(ocrServiceProvider),
    catalog: ref.watch(catalogRepositoryProvider),
    activeStoreId: () => ref.read(activeStoreIdProvider),
  );
});
