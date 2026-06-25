import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/media_picker_service.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../data/intelligence_ocr_service.dart';
import '../domain/brouillon_alimentation.dart';

/// Origine de l'alimentation du stock par OCR (R10.1) : photo de facture,
/// import d'un fichier PDF ou import d'un fichier Excel.
enum StockFeedPickSource {
  /// Prise de photo (caméra) d'une facture d'achat.
  photo,

  /// Import d'une facture au format PDF.
  pdf,

  /// Import d'une facture au format Excel.
  excel,
}

/// Phase courante du parcours d'alimentation du stock par OCR.
enum StockFeedPhase {
  /// État initial : aucun document sélectionné, aucune extraction en cours.
  idle,

  /// Sélection de fichier et/ou extraction OCR en cours (non bloquant).
  working,

  /// Un [BrouillonAlimentation] exploitable est disponible (R10.2, R10.3) ;
  /// la `presentation` enchaîne vers l'écran de révision (tâche 9.2).
  ready,

  /// Hors réseau : la demande a été placée en `File_Sync`, message FR (R10.4).
  offlineQueued,

  /// Aucun Article_Extrait obtenu : message FR réessayer/saisie manuelle (R10.5).
  empty,

  /// L'extraction a échoué : message FR réessayer/saisie manuelle (R10.5).
  failed,
}

/// État immuable du [StockFeedController].
///
/// Ne contient jamais de token ni de donnée sensible (R16.3) : seulement la
/// phase courante, le brouillon construit (en cas de succès) et un message
/// français destiné à l'utilisateur (issues non bloquantes).
@immutable
class StockFeedState {
  const StockFeedState({
    this.phase = StockFeedPhase.idle,
    this.draft,
    this.message,
    this.canOpenSettings = false,
  });

  /// Phase courante du parcours.
  final StockFeedPhase phase;

  /// Brouillon construit en cas de succès ([StockFeedPhase.ready]), sinon `null`.
  final BrouillonAlimentation? draft;

  /// Message français destiné à l'utilisateur (issues non-succès), sinon `null`.
  final String? message;

  /// `true` lorsqu'une permission a été refusée et que l'on peut proposer
  /// l'ouverture des réglages système (R21.4).
  final bool canOpenSettings;

  /// `true` pendant la sélection/extraction (affichage d'un indicateur).
  bool get isWorking => phase == StockFeedPhase.working;

  /// `true` si un brouillon exploitable est disponible.
  bool get isReady => phase == StockFeedPhase.ready && draft != null;
}

/// Abstraction de sélection de fichier/photo de facture (R10.1).
///
/// Découple le contrôleur de tout plugin (`image_picker` / `file_picker`) : la
/// production surcharge [stockFeedFilePickerProvider] avec une implémentation
/// adossée aux plugins natifs, tandis que les tests injectent une implémentation
/// factice fournissant des octets simulés. Aucune liaison directe à un plugin
/// n'est faite ici, afin de ne jamais casser les widget tests.
// ignore: one_member_abstracts
abstract class StockFeedFilePicker {
  /// Sélectionne une facture selon la [source] et retourne les octets à
  /// extraire, ou `null` si l'utilisateur annule la sélection.
  Future<OcrFileUpload?> pick(StockFeedPickSource source);
}

/// StockFeedController — couche `application` (Riverpod) de l'alimentation du
/// stock par OCR (R10.1, R10.4, R10.5).
///
/// Orchestre, **sans jamais bloquer** le cœur métier hors ligne :
/// 1. la sélection d'une facture (photo / import PDF ou Excel) via le
///    [StockFeedFilePicker] injecté ;
/// 2. l'extraction des Article_Extrait via le [IntelligenceOcrService]
///    (réutilisé de la tâche 7.1 — jamais recréé) ;
/// 3. l'exposition du [BrouillonAlimentation] résultant ([StockFeedPhase.ready]),
///    ou des états de message français hors réseau (R10.4) / extraction vide
///    (R10.5).
///
/// Le `storeId` (Boutique_Active) est résolu paresseusement via `activeStoreId`
/// (cf. `activeStoreIdProvider`) afin que l'extraction soit toujours rattachée à
/// la bonne Boutique. Le contrôleur ne lève jamais : toute condition d'erreur est
/// reflétée dans [StockFeedState.message] en français.
class StockFeedController extends StateNotifier<StockFeedState> {
  StockFeedController({
    required IntelligenceOcrService ocrService,
    required StockFeedFilePicker filePicker,
    required String Function() activeStoreId,
    MediaPickerService? mediaPicker,
  })  : _ocrService = ocrService,
        _filePicker = filePicker,
        _activeStoreId = activeStoreId,
        _mediaPicker = mediaPicker,
        super(const StockFeedState());

  final IntelligenceOcrService _ocrService;
  final StockFeedFilePicker _filePicker;
  final String Function() _activeStoreId;
  final MediaPickerService? _mediaPicker;

  /// Message FR affiché lorsqu'aucune Boutique_Active n'est sélectionnée.
  static const String noActiveStoreMessage =
      "Sélectionnez d'abord une boutique avant d'alimenter le stock.";

  /// Lance l'alimentation du stock à partir de la [source] choisie : sélection
  /// du document, puis extraction OCR.
  ///
  /// Ne lève jamais : les issues hors réseau / vide / échec sont exprimées par
  /// la phase et un message français non bloquant.
  Future<void> feed(StockFeedPickSource source) async {
    final storeId = _activeStoreId().trim();
    if (storeId.isEmpty) {
      state = const StockFeedState(
        phase: StockFeedPhase.failed,
        message: noActiveStoreMessage,
      );
      return;
    }

    state = const StockFeedState(phase: StockFeedPhase.working);

    final OcrFileUpload? file;
    try {
      file = await _filePicker.pick(source);
    } on MediaPermissionDeniedException catch (e) {
      // Permission appareil photo / fichiers refusée (R21.4) : message FR et
      // proposition d'ouvrir les réglages, sans bloquer le cœur métier.
      state = StockFeedState(
        phase: StockFeedPhase.failed,
        message: e.message,
        canOpenSettings: true,
      );
      return;
    } on Object {
      // Sélection impossible (plugin indisponible, annulation interne…) :
      // on revient à l'état initial sans bloquer le cœur métier.
      state = const StockFeedState();
      return;
    }

    if (file == null) {
      // Sélection annulée par l'utilisateur : retour à l'état initial.
      state = const StockFeedState();
      return;
    }

    final result = await _ocrService.extract(file, storeId: storeId);
    switch (result.status) {
      case OcrExtractionStatus.success:
        state = StockFeedState(
          phase: StockFeedPhase.ready,
          draft: result.draft,
        );
      case OcrExtractionStatus.offlineQueued:
        state = StockFeedState(
          phase: StockFeedPhase.offlineQueued,
          message: result.message,
        );
      case OcrExtractionStatus.empty:
        state = StockFeedState(
          phase: StockFeedPhase.empty,
          message: result.message,
        );
      case OcrExtractionStatus.failed:
        state = StockFeedState(
          phase: StockFeedPhase.failed,
          message: result.message,
        );
    }
  }

  /// Réinitialise l'état (après navigation vers la révision ou pour réessayer).
  void reset() => state = const StockFeedState();

  /// Ouvre les réglages système de l'application pour accorder une permission
  /// refusée (R21.4). Sans effet si aucun [MediaPickerService] n'est injecté.
  Future<bool> openDeviceSettings() async {
    final picker = _mediaPicker;
    if (picker == null) return false;
    return picker.openSettings();
  }
}

/// Provider du [StockFeedFilePicker].
///
/// **Doit être surchargé à l'amorçage de l'app** par une implémentation adossée
/// aux plugins natifs (`image_picker` pour la photo, `file_picker` pour PDF /
/// Excel), au même titre que les autres seams matériels. Laisser ce provider non
/// surchargé est une erreur de configuration : on lève explicitement plutôt que
/// de lier un plugin en dur (ce qui casserait les widget tests).
final stockFeedFilePickerProvider = Provider<StockFeedFilePicker>(
  (ref) => throw UnimplementedError(
    "stockFeedFilePickerProvider doit être surchargé à l'amorçage "
    '(bootstrap) avec une implémentation adossée aux plugins de sélection '
    'de fichier/photo.',
  ),
);

/// Provider du [StockFeedController], observé par l'écran d'alimentation du
/// stock par OCR (tâche 9.1). `autoDispose` : l'état de sélection/extraction est
/// réinitialisé en quittant l'écran.
final stockFeedControllerProvider =
    StateNotifierProvider.autoDispose<StockFeedController, StockFeedState>(
  (ref) => StockFeedController(
    ocrService: ref.watch(intelligenceOcrServiceProvider),
    filePicker: ref.watch(stockFeedFilePickerProvider),
    activeStoreId: () => ref.read(activeStoreIdProvider),
    mediaPicker: ref.watch(mediaPickerServiceProvider),
  ),
);
