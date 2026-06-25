import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/data/media_picker_service.dart';
import 'application/stock_feed_controller.dart'
    show
        StockFeedFilePicker,
        StockFeedPickSource,
        stockFeedFilePickerProvider;
import 'data/intelligence_ocr_service.dart'
    show
        OcrExtractionQueue,
        OcrFileUpload,
        PendingOcrExtraction,
        intelligenceOcrExtractionQueueProvider;

/// Amorçage (bootstrap) de la couche intelligence — surcharges de providers
/// matériels (tâche 11.1, câblage ; tâche 14.1, sélecteurs réels).
///
/// Deux seams de la couche intelligence sont laissés **abstraits** et lèvent
/// tant qu'ils ne sont pas surchargés (erreur de configuration explicite plutôt
/// qu'un branchement de plugin en dur qui casserait les widget tests) :
///
/// 1. [stockFeedFilePickerProvider] — sélection d'une facture (photo / PDF /
///    Excel) pour l'alimentation du stock par OCR (R10.1, R21.1, R21.2).
/// 2. [intelligenceOcrExtractionQueueProvider] — `File_Sync` des demandes
///    d'extraction OCR différées hors réseau (R10.4).
///
/// [intelligenceBootstrapOverrides] fournit des liaisons **réelles et non
/// bloquantes** pour ces deux seams afin que le chemin nominal de l'app ne lève
/// jamais.
///
/// ## Sélecteurs réels (tâche 14.1, R21)
/// Le sélecteur de facture est désormais adossé au [MediaPickerService] réel
/// (`image_picker` pour la photo, `file_picker` pour PDF/Excel). En contexte de
/// test « headless » — aucun plugin enregistré — le service retourne `null`
/// (sélection considérée annulée) **sans lever**, ce qui préserve strictement
/// les widget tests et les parcours OCR existants (R21.5). Une permission
/// refusée remonte une [MediaPermissionDeniedException] que le
/// `StockFeedController` traduit en message français (R21.4).
///
/// La `File_Sync` d'extractions OCR ([InMemoryOcrExtractionQueue]) reste un
/// binding **en mémoire** (non persisté entre deux lancements) en attendant la
/// File_OCR persistante Drift (tâche 3.4) ; elle ne bloque ni ne lève jamais.
List<Override> intelligenceBootstrapOverrides({
  MediaPickerService? mediaPicker,
}) {
  final picker = mediaPicker ?? PluginMediaPickerService();
  return <Override>[
    mediaPickerServiceProvider.overrideWithValue(picker),
    stockFeedFilePickerProvider
        .overrideWithValue(MediaPickerStockFeedFilePicker(picker)),
    intelligenceOcrExtractionQueueProvider
        .overrideWithValue(InMemoryOcrExtractionQueue()),
  ];
}

/// Sélecteur de facture réel (R21.1, R21.2) : adapte le [MediaPickerService]
/// (plugins `image_picker` / `file_picker`) au contrat [StockFeedFilePicker]
/// attendu par le `StockFeedController`, en produisant un [OcrFileUpload].
///
/// - [StockFeedPickSource.photo] ⇒ `MediaPickerService.pickImage` (caméra) ;
/// - [StockFeedPickSource.pdf] / [StockFeedPickSource.excel] ⇒
///   `MediaPickerService.pickDocument` (PDF/Excel).
///
/// L'annulation et l'indisponibilité de plugin retournent `null`. Une permission
/// refusée propage la [MediaPermissionDeniedException] (message FR géré en
/// amont par le contrôleur, R21.4) afin de ne pas la masquer silencieusement.
class MediaPickerStockFeedFilePicker implements StockFeedFilePicker {
  const MediaPickerStockFeedFilePicker(this._mediaPicker);

  final MediaPickerService _mediaPicker;

  @override
  Future<OcrFileUpload?> pick(StockFeedPickSource source) async {
    switch (source) {
      case StockFeedPickSource.photo:
        final image = await _mediaPicker.pickImage();
        if (image == null) return null;
        return OcrFileUpload(
          bytes: image.bytes,
          filename: image.name,
          contentType: image.mimeType,
        );
      case StockFeedPickSource.pdf:
      case StockFeedPickSource.excel:
        final document = await _mediaPicker.pickDocument();
        if (document == null) return null;
        return OcrFileUpload(
          bytes: document.bytes,
          filename: document.name,
          contentType: document.mimeType,
        );
    }
  }
}

/// `File_Sync` en mémoire des demandes d'extraction OCR différées (R10.4).
///
/// Binding minimal non bloquant : conserve les demandes hors réseau dans une
/// liste en mémoire (perdue au redémarrage). Suffit à garantir que le chemin
/// nominal ne lève jamais ; une implémentation persistante (adossée au
/// Stockage_Local) pourra la remplacer ultérieurement sans changer le câblage.
class InMemoryOcrExtractionQueue implements OcrExtractionQueue {
  InMemoryOcrExtractionQueue();

  final List<PendingOcrExtraction> _pending = <PendingOcrExtraction>[];

  /// Demandes d'extraction actuellement en attente (lecture seule).
  List<PendingOcrExtraction> get pending =>
      List<PendingOcrExtraction>.unmodifiable(_pending);

  @override
  Future<void> enqueue(PendingOcrExtraction extraction) async {
    _pending.add(extraction);
  }
}
