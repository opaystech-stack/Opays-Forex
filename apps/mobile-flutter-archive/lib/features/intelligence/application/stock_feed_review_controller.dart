import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../../../domain/money.dart';
import '../data/stock_feed_repository.dart';
import '../domain/brouillon_alimentation.dart';
import '../domain/extracted_item.dart';
import '../domain/fuzzy_matcher.dart';
import '../domain/match_candidate.dart';

/// ReviewCatalogueSource — lecture **offline-first** du Catalogue de la
/// Boutique_Active sous forme de [Product] (table Drift), consommé tel quel par
/// le [FuzzyMatcher] (R11.2).
///
/// On lit directement la table `products` (et non `PosProduct`) car le contrat
/// du [FuzzyMatcher.match] opère sur des [Product] : nom canonique + identifiant
/// stable nécessaires au rattachement (R11.3). Aucun appel réseau : le Catalogue
/// est la source de vérité locale, filtrée par `store_id` (isolation
/// multi-boutique).
// ignore: one_member_abstracts
abstract class ReviewCatalogueSource {
  /// Produits de la Boutique_Active `storeId` ; liste vide si aucune.
  Future<List<Product>> productsForStore(String storeId);
}

/// Implémentation Drift de [ReviewCatalogueSource].
class DriftReviewCatalogueSource implements ReviewCatalogueSource {
  DriftReviewCatalogueSource(this._db);

  final AppDatabase _db;

  @override
  Future<List<Product>> productsForStore(String storeId) {
    final query = _db.select(_db.products);
    if (storeId.isNotEmpty) {
      query.where((t) => t.storeId.equals(storeId));
    }
    return query.get();
  }
}

/// Source du Catalogue local (en [Product]) pour la révision OCR.
final reviewCatalogueSourceProvider = Provider<ReviewCatalogueSource>(
  (ref) => DriftReviewCatalogueSource(ref.watch(appDatabaseProvider)),
);

/// État immuable de l'écran de révision OCR (R11.1–R11.4).
///
/// Porte le [BrouillonAlimentation] éditable, le Catalogue chargé pour le
/// Fuzzy_Match, l'état de validation (en cours / erreur / résultat) et un
/// indice français bloquant tant qu'un coût unitaire manque (R11.4).
@immutable
class StockFeedReviewState {
  const StockFeedReviewState({
    required this.draft,
    this.catalogue = const <Product>[],
    this.catalogueLoaded = false,
    this.isCommitting = false,
    this.errorMessage,
    this.result,
  });

  /// Brouillon en cours de révision (source de vérité de l'écran).
  final BrouillonAlimentation draft;

  /// Catalogue de la Boutique_Active pour le Fuzzy_Match (R11.2).
  final List<Product> catalogue;

  /// `true` une fois le Catalogue chargé depuis le Stockage_Local.
  final bool catalogueLoaded;

  /// `true` pendant l'appel à [StockFeedRepository.validateAndCommit].
  final bool isCommitting;

  /// Message d'erreur français de la dernière tentative de validation, ou null.
  final String? errorMessage;

  /// Résultat de la validation réussie, ou null tant qu'elle n'a pas abouti.
  final StockFeedCommitResult? result;

  /// `true` ssi la validation a abouti (mouvements créés en local).
  bool get isCommitted => result != null;

  /// Articles dont le coût unitaire manque encore (bloquant, R11.4).
  List<ExtractedItem> get itemsMissingCost => draft.itemsMissingCost;

  /// Articles dont la quantité n'est pas strictement positive (bloquant).
  List<ExtractedItem> get itemsInvalidQuantity =>
      draft.items.where((item) => item.quantity <= 0).toList(growable: false);

  /// `true` ssi la validation est autorisée : brouillon non vide, chaque article
  /// porte un coût unitaire valide (R11.4) ET une quantité strictement positive,
  /// et aucune validation n'est déjà en cours. Pilote l'activation du bouton de
  /// validation côté `presentation`.
  bool get canValidate =>
      !isCommitting &&
      !isCommitted &&
      draft.items.isNotEmpty &&
      draft.items.every((item) => item.hasUnitCost && item.quantity > 0);

  /// Indice français expliquant pourquoi la validation est bloquée, ou null si
  /// elle est possible (R11.4). Affiché sous le bouton désactivé.
  String? get validationHint {
    if (draft.items.isEmpty) {
      return 'Ajoutez au moins un article avant de valider.';
    }
    final missing = itemsMissingCost.length;
    if (missing > 0) {
      return "Saisissez le coût d'achat unitaire de $missing article(s) "
          'pour activer la validation.';
    }
    final badQty = itemsInvalidQuantity.length;
    if (badQty > 0) {
      return 'Indiquez une quantité supérieure à zéro pour $badQty article(s).';
    }
    return null;
  }

  StockFeedReviewState copyWith({
    BrouillonAlimentation? draft,
    List<Product>? catalogue,
    bool? catalogueLoaded,
    bool? isCommitting,
    StockFeedCommitResult? result,
    String? errorMessage,
    bool clearError = false,
    bool clearResult = false,
  }) {
    return StockFeedReviewState(
      draft: draft ?? this.draft,
      catalogue: catalogue ?? this.catalogue,
      catalogueLoaded: catalogueLoaded ?? this.catalogueLoaded,
      isCommitting: isCommitting ?? this.isCommitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      result: clearResult ? null : (result ?? this.result),
    );
  }
}

/// StockFeedReviewController — couche `application` (Riverpod) de la révision des
/// Article_Extrait avant validation en Mouvement_Stock_IN (R11.1–R11.4).
///
/// ## Responsabilités
/// * détenir le [BrouillonAlimentation] éditable : modification du libellé, de
///   la quantité et du coût unitaire `unitCostMinor` de chaque article (R11.1) ;
/// * proposer, pour chaque article, des candidats de Fuzzy_Match issus
///   **exclusivement** du Catalogue de la Boutique_Active via le [FuzzyMatcher]
///   (R11.2) ;
/// * rattacher un article à un produit existant lorsqu'un candidat est accepté
///   (R11.3) ;
/// * **bloquer** la validation tant qu'un article n'a pas de coût unitaire
///   valide (R11.4) — exposé par [StockFeedReviewState.canValidate] /
///   [StockFeedReviewState.validationHint] ;
/// * déléguer la validation à [StockFeedRepository.validateAndCommit]
///   (local-first, crée les Mouvement_Stock_IN + File_Sync).
///
/// La logique de Fuzzy_Match et de validation `Money` n'est jamais dupliquée :
/// elle réutilise le [FuzzyMatcher] (domaine) et le [StockFeedRepository]
/// (data). Le contrôleur reste pur d'I/O hormis le chargement du Catalogue et
/// l'appel de validation, ce qui le rend testable.
class StockFeedReviewController extends StateNotifier<StockFeedReviewState> {
  StockFeedReviewController({
    required BrouillonAlimentation initialDraft,
    required StockFeedRepository repository,
    required String tenantId,
    required Future<List<Product>> Function() loadCatalogue,
    FuzzyMatcher? matcher,
  })  : _repository = repository,
        _tenantId = tenantId,
        _loadCatalogue = loadCatalogue,
        _matcher = matcher ??
            const TokenSimilarityFuzzyMatcher(minScore: 0.34, maxCandidates: 3),
        super(StockFeedReviewState(draft: initialDraft)) {
    _initCatalogue();
  }

  final StockFeedRepository _repository;
  final String _tenantId;
  final Future<List<Product>> Function() _loadCatalogue;
  final FuzzyMatcher _matcher;

  Future<void> _initCatalogue() async {
    try {
      final catalogue = await _loadCatalogue();
      if (!mounted) return;
      state = state.copyWith(catalogue: catalogue, catalogueLoaded: true);
    } catch (_) {
      // Le Catalogue indisponible n'empêche pas la révision/validation manuelle
      // (offline-first, jamais de blocage) : on marque simplement « chargé ».
      if (!mounted) return;
      state = state.copyWith(catalogueLoaded: true);
    }
  }

  /// Candidats de Fuzzy_Match pour l'article d'indice [index], triés par score
  /// décroissant et issus du Catalogue de la Boutique_Active (R11.2). Liste vide
  /// si l'indice est hors bornes ou si aucun candidat ne dépasse le seuil.
  List<MatchCandidate> candidatesFor(int index) {
    if (index < 0 || index >= state.draft.items.length) {
      return const <MatchCandidate>[];
    }
    return _matcher.match(state.draft.items[index], state.catalogue);
  }

  /// Modifie le libellé de l'article [index] (R11.1).
  void editLabel(int index, String label) {
    _updateItem(index, (item) => item.copyWith(label: label.trim()));
  }

  /// Modifie la quantité de l'article [index] (R11.1).
  void editQuantity(int index, int quantity) {
    final safe = quantity < 0 ? 0 : quantity;
    _updateItem(index, (item) => item.copyWith(quantity: safe));
  }

  /// Renseigne le coût unitaire `unitCostMinor` (entier d'unités mineures) de
  /// l'article [index] en [Money] (R11.6). La devise est conservée si déjà
  /// présente, sinon [currency] (USD par défaut).
  void setUnitCostMinor(int index, int amountMinor, {Currency? currency}) {
    final safe = amountMinor < 0 ? 0 : amountMinor;
    _updateItem(index, (item) {
      final cur = currency ?? item.unitCost?.currency ?? Currency.usd;
      return item.copyWith(unitCost: Money.of(safe, cur));
    });
  }

  /// Efface le coût unitaire de l'article [index] (rebloque la validation,
  /// R11.4).
  void clearUnitCost(int index) {
    _updateItem(
      index,
      (item) => ExtractedItem(
        label: item.label,
        quantity: item.quantity,
        matchedProductId: item.matchedProductId,
      ),
    );
  }

  /// Accepte un Fuzzy_Match : rattache l'article [index] au produit existant du
  /// Catalogue (R11.3) et adopte son nom canonique pour l'affichage.
  void acceptCandidate(int index, MatchCandidate candidate) {
    _updateItem(
      index,
      (item) => item.copyWith(
        matchedProductId: candidate.productId,
        label: candidate.name,
      ),
    );
  }

  /// Annule le rattachement d'un article à un produit (R11.3).
  void clearMatch(int index) {
    _updateItem(
      index,
      (item) => ExtractedItem(
        label: item.label,
        quantity: item.quantity,
        unitCost: item.unitCost,
      ),
    );
  }

  /// Valide le brouillon et crée les Mouvement_Stock_IN via le
  /// [StockFeedRepository] (local-first, R11.5). Ne fait rien si la validation
  /// est bloquée ([StockFeedReviewState.canValidate] faux, R11.4).
  ///
  /// Retourne `true` si la validation a abouti. En cas d'échec, l'erreur est
  /// exposée dans [StockFeedReviewState.errorMessage].
  Future<bool> commit() async {
    if (!state.canValidate) return false;
    state = state.copyWith(isCommitting: true, clearError: true);
    try {
      final result = await _repository.validateAndCommit(
        state.draft,
        tenantId: _tenantId,
      );
      if (!mounted) return true;
      state = state.copyWith(isCommitting: false, result: result);
      return true;
    } on StockFeedValidationException catch (e) {
      if (!mounted) return false;
      state = state.copyWith(isCommitting: false, errorMessage: e.message);
      return false;
    } catch (e) {
      if (!mounted) return false;
      state = state.copyWith(
        isCommitting: false,
        errorMessage: 'Échec de la validation. Réessayez : $e',
      );
      return false;
    }
  }

  void _updateItem(
    int index,
    ExtractedItem Function(ExtractedItem item) transform,
  ) {
    final items = state.draft.items;
    if (index < 0 || index >= items.length) return;
    final updated = <ExtractedItem>[
      for (var i = 0; i < items.length; i++)
        if (i == index) transform(items[i]) else items[i],
    ];
    state = state.copyWith(
      draft: state.draft.copyWith(items: updated),
      clearError: true,
    );
  }
}

/// Provider famille du [StockFeedReviewController], paramétré par le
/// [BrouillonAlimentation] initial à réviser.
///
/// Câble le [StockFeedRepository] (local-first), l'attribution Tenant +
/// Boutique_Active ([stockFeedAttributionProvider]) et la source de Catalogue
/// locale ([reviewCatalogueSourceProvider]). `autoDispose` pour libérer l'état
/// en quittant l'écran de révision.
final stockFeedReviewControllerProvider = StateNotifierProvider.autoDispose
    .family<StockFeedReviewController, StockFeedReviewState, BrouillonAlimentation>(
  (ref, draft) {
    final attribution = ref.watch(stockFeedAttributionProvider);
    final catalogueSource = ref.watch(reviewCatalogueSourceProvider);
    return StockFeedReviewController(
      initialDraft: draft,
      repository: ref.watch(stockFeedRepositoryProvider),
      tenantId: attribution.tenantId,
      loadCatalogue: () => catalogueSource.productsForStore(draft.storeId),
    );
  },
);
