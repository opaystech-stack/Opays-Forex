import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../domain/entities/cart_line.dart';
import '../../../domain/entities/sale_draft.dart';
import '../../../domain/entities/sale_result.dart';
import '../../../domain/money.dart';
import '../../pos/data/catalog_source.dart';
import '../../pos/data/sales_repository.dart';
import '../../pos/domain/pos_models.dart';
import '../../pos/domain/stock_service.dart';
import '../data/speech_to_text_stt_service.dart';
import '../domain/stt_service.dart';
import '../domain/transcript_parser.dart';

/// État de la dictée vocale.
enum VoiceSaleStatus {
  /// Au repos : prêt à écouter.
  idle,

  /// Écoute en cours (le micro capte la voix sur l'appareil).
  listening,

  /// Brouillon construit, en attente de confirmation au « portail ».
  awaitingConfirmation,
}

/// Entrée d'historique d'une vente **confirmée** (affichée dans la liste).
class ConfirmedSaleEntry {
  const ConfirmedSaleEntry({
    required this.label,
    required this.totalMinor,
    required this.currency,
    required this.at,
  });

  final String label;
  final int totalMinor;
  final Currency currency;
  final DateTime at;
}

/// État immuable de l'écran de vente vocale.
class VoiceSaleState {
  const VoiceSaleState({
    this.status = VoiceSaleStatus.idle,
    this.transcript = '',
    this.pendingDraft,
    this.pendingShortages = const [],
    this.history = const [],
    this.message,
  });

  /// Phase courante de la dictée.
  final VoiceSaleStatus status;

  /// Transcript reconnu (partiel pendant l'écoute, final à l'arrêt).
  final String transcript;

  /// Brouillon de vente construit, **non encore persisté** (Gatekeeper). Tant
  /// qu'il n'a pas franchi le portail de confirmation, aucune écriture n'a lieu.
  final SaleDraft? pendingDraft;

  /// Avertissements de stock insuffisant (NON bloquants, R10.5) à afficher dans
  /// la pop-up de confirmation. La vente reste possible.
  final List<StockShortage> pendingShortages;

  /// Historique des ventes confirmées (plus récentes en tête).
  final List<ConfirmedSaleEntry> history;

  /// Message en français à présenter au Commercant (ex. « Aucun produit
  /// reconnu »). Jamais de message « connexion requise » (R10.4).
  final String? message;

  bool get isListening => status == VoiceSaleStatus.listening;
  bool get hasPendingDraft => pendingDraft != null;

  VoiceSaleState copyWith({
    VoiceSaleStatus? status,
    String? transcript,
    SaleDraft? pendingDraft,
    List<StockShortage>? pendingShortages,
    List<ConfirmedSaleEntry>? history,
    String? message,
    bool clearPendingDraft = false,
    bool clearMessage = false,
  }) {
    return VoiceSaleState(
      status: status ?? this.status,
      transcript: transcript ?? this.transcript,
      pendingDraft: clearPendingDraft ? null : (pendingDraft ?? this.pendingDraft),
      pendingShortages: pendingShortages ?? this.pendingShortages,
      history: history ?? this.history,
      message: clearMessage ? null : (message ?? this.message),
    );
  }
}

/// VoiceSaleController — orchestration de la **vente vocale** sous le pattern
/// Gatekeeper (architecture critique inspirée de Jarvis-OS).
///
/// ## Chaîne imposée (la voix n'écrit JAMAIS en base directement)
/// 1. **Capture** : [startListening] active le STT on-device ; les résultats
///    alimentent [VoiceSaleState.transcript] (offline, aucun réseau — R10.4).
/// 2. **Parsing en mémoire** : [stopAndBuildDraft] convertit le transcript en
///    [CartLine] via [TranscriptParser] (logique pure) puis construit un
///    [SaleDraft] immuable (`SaleType.voice`) **détenu en mémoire uniquement**.
///    Un avertissement de stock insuffisant est pré-calculé sans rien persister
///    (R10.5, non bloquant).
/// 3. **Portail de confirmation** : l'UI affiche la pop-up ; rien n'est écrit.
/// 4. **Commit** : sur confirmation explicite seulement, [confirmPendingSale]
///    délègue à [SalesRepository.commitConfirmedSale] (écriture locale + File_Sync
///    via le Gatekeeper d'écriture), en attribuant la Vente au Tenant et à la
///    Boutique_Active résolus par `saleAttributionProvider`.
///
/// [discardPendingSale] abandonne le brouillon sans aucune trace persistée.
class VoiceSaleController extends StateNotifier<VoiceSaleState> {
  VoiceSaleController({
    required SttService stt,
    required SalesRepository salesRepository,
    required CatalogSource catalogSource,
    required ({String tenantId, String storeId}) Function() attribution,
    TranscriptParser parser = const TranscriptParser(),
  })  : _stt = stt,
        _salesRepository = salesRepository,
        _catalogSource = catalogSource,
        _attribution = attribution,
        _parser = parser,
        super(const VoiceSaleState());

  final SttService _stt;
  final SalesRepository _salesRepository;
  final CatalogSource _catalogSource;
  final ({String tenantId, String storeId}) Function() _attribution;
  final TranscriptParser _parser;

  /// Catalogue chargé localement pour le rapprochement du transcript.
  List<PosProduct> _catalog = const [];

  /// Démarre l'écoute vocale (sur l'appareil, sans réseau).
  ///
  /// Charge d'abord le Catalogue de la Boutique_Active depuis le Stockage_Local,
  /// puis initialise et démarre le moteur STT. Si la dictée n'est pas disponible
  /// (permission refusée, matériel absent), l'état revient au repos avec un
  /// message français — jamais de blocage.
  Future<void> startListening() async {
    state = state.copyWith(
      status: VoiceSaleStatus.listening,
      transcript: '',
      clearPendingDraft: true,
      pendingShortages: const [],
      clearMessage: true,
    );

    _catalog = await _catalogSource.productsForStore(_attribution().storeId);

    final available = await _stt.initialize();
    if (!available) {
      state = state.copyWith(
        status: VoiceSaleStatus.idle,
        message: 'La dictée vocale n’est pas disponible sur cet appareil.',
      );
      return;
    }

    await _stt.startListening(
      onResult: (result) {
        // Ignore les résultats tardifs après l'arrêt.
        if (state.status != VoiceSaleStatus.listening) return;
        state = state.copyWith(transcript: result.transcript);
      },
    );
  }

  /// Arrête l'écoute et construit le [SaleDraft] (en mémoire) à partir du
  /// transcript reconnu. Retourne `true` si un brouillon non vide a été produit
  /// (le « portail » de confirmation peut s'ouvrir), `false` sinon (message
  /// français « aucun produit reconnu »).
  ///
  /// **Aucune écriture** n'est effectuée ici : le brouillon attend la confirmation.
  Future<bool> stopAndBuildDraft() async {
    await _stt.stopListening();

    final lines = _parser.parse(state.transcript, _catalog);
    if (lines.isEmpty) {
      state = state.copyWith(
        status: VoiceSaleStatus.idle,
        clearPendingDraft: true,
        pendingShortages: const [],
        message: 'Aucun produit reconnu. Réessayez ou utilisez la caisse.',
      );
      return false;
    }

    final draft = SaleDraft(
      lines: lines,
      currency: _currencyFor(lines),
      saleType: SaleType.voice,
    );

    // Avertissement non bloquant de stock insuffisant (R10.5), calculé sans rien
    // persister.
    final shortages = await _salesRepository.previewShortages(draft);

    state = state.copyWith(
      status: VoiceSaleStatus.awaitingConfirmation,
      pendingDraft: draft,
      pendingShortages: shortages,
      clearMessage: true,
    );
    return true;
  }

  /// Franchit le portail : persiste la Vente confirmée via le Gatekeeper
  /// ([SalesRepository.commitConfirmedSale]) puis l'ajoute à l'historique.
  ///
  /// L'attribution (Tenant + Boutique_Active) est résolue au moment de la
  /// confirmation (R10.6). La Vente est enregistrée localement d'abord, même
  /// hors réseau et même en cas de stock insuffisant (R10.1, R10.3).
  Future<SaleResult?> confirmPendingSale() async {
    final draft = state.pendingDraft;
    if (draft == null) return null;

    final attribution = _attribution();
    final result = await _salesRepository.commitConfirmedSale(
      draft,
      tenantId: attribution.tenantId,
      storeId: attribution.storeId,
    );

    final entry = ConfirmedSaleEntry(
      label: _draftLabel(draft),
      totalMinor: result.totalMinor,
      currency: result.currency,
      at: DateTime.now(),
    );

    state = state.copyWith(
      status: VoiceSaleStatus.idle,
      history: [entry, ...state.history],
      clearPendingDraft: true,
      pendingShortages: const [],
      transcript: '',
      clearMessage: true,
    );
    return result;
  }

  /// Abandonne le brouillon en attente sans aucune persistance (Gatekeeper :
  /// un brouillon non confirmé ne laisse aucune trace).
  void discardPendingSale() {
    state = state.copyWith(
      status: VoiceSaleStatus.idle,
      clearPendingDraft: true,
      pendingShortages: const [],
      transcript: '',
      clearMessage: true,
    );
  }

  /// Devise du brouillon : celle de la première ligne reconnue (catalogue
  /// supposé mono-devise par Boutique). USD par défaut si introuvable.
  Currency _currencyFor(List<CartLine> lines) {
    final first = lines.first.productId;
    for (final product in _catalog) {
      if (product.id == first) return product.currency;
    }
    return Currency.usd;
  }

  static String _draftLabel(SaleDraft draft) {
    return draft.lines
        .map((l) => '${l.quantity}× ${l.name}')
        .join(', ');
  }
}

/// Fournit l'implémentation STT (surchargée par un faux en test).
///
/// Privacy-by-design : reconnaissance **sur l'appareil** (steering IA & données).
final sttServiceProvider = Provider<SttService>(
  (ref) => SpeechToTextSttService(),
);

/// Contrôleur de la vente vocale (couche `application`).
///
/// Câble le STT, le [SalesRepository] (Gatekeeper d'écriture), la source de
/// Catalogue locale et l'attribution Tenant/Boutique_Active. `autoDispose` pour
/// libérer le moteur vocal en quittant l'écran.
final voiceSaleControllerProvider =
    StateNotifierProvider.autoDispose<VoiceSaleController, VoiceSaleState>(
  (ref) => VoiceSaleController(
    stt: ref.watch(sttServiceProvider),
    salesRepository: ref.watch(salesRepositoryProvider),
    catalogSource: ref.watch(catalogSourceProvider),
    attribution: () => ref.read(saleAttributionProvider),
  ),
);
