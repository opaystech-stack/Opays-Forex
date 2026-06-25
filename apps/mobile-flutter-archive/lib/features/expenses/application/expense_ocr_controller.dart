import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../admin/stores/application/store_selector_controller.dart';
import '../../intelligence/data/ocr_queue_repository.dart';
import '../../intelligence/domain/ocr_request.dart';
import '../data/expense_repository.dart';
import '../domain/expense_ocr_mapper.dart';
import '../domain/receipt_validator.dart';
import 'expense_controller.dart';
import 'expense_entry_state.dart';

/// OcrReceiptCapture — descripteur **plateforme-agnostique** d'un Recu capturé,
/// fourni au [ExpenseOcrController] (R3).
///
/// Découple le contrôleur de tout plugin (`image_picker`) : la couche
/// présentation/bootstrap fournit le chemin local, la taille et le format ; les
/// tests injectent des valeurs simulées. Le contrôleur ne lit jamais le système
/// de fichiers directement.
class OcrReceiptCapture {
  /// Construit un descripteur de Recu capturé.
  const OcrReceiptCapture({
    required this.localImagePath,
    required this.sizeBytes,
    this.mimeTypeOrExtension,
  });

  /// Chemin local de l'image (jamais une donnée réseau), enfilé en File_OCR.
  final String localImagePath;

  /// Taille de l'image en octets (validée ≤ 10 Mo, R3.7).
  final int sizeBytes;

  /// Type MIME ou extension (validé ∈ {JPEG, PNG}, R3.7).
  final String? mimeTypeOrExtension;
}

/// ReceiptOcrExtraction — sortie **non fiable** de l'extraction d'un Recu par le
/// Service_OCR : montant en unités mineures et fournisseur (R3.2, R3.5).
///
/// Un montant absent (`null`) traduit une extraction sans montant exploitable
/// (R3.5) ; le mapping en Brouillon_Depense est délégué à l'[ExpenseOcrMapper].
class ReceiptOcrExtraction {
  /// Construit un résultat d'extraction de Recu.
  const ReceiptOcrExtraction({this.amountMinor, this.supplier});

  /// Montant extrait en unités mineures, ou `null` si aucun montant (R3.5).
  final int? amountMinor;

  /// Fournisseur extrait, ou `null` si absent.
  final String? supplier;

  /// `true` si un montant strictement positif a été extrait.
  bool get hasAmount => amountMinor != null && amountMinor! > 0;
}

/// ReceiptOcrService — abstraction d'extraction d'un Recu (montant +
/// fournisseur) via le Service_OCR derrière le Backend (R3.1).
///
/// Interchangeable (point d'extension du Service_OCR) : l'implémentation HTTP de
/// production est branchée au câblage final ; les tests injectent un double. Le
/// délai d'attente (30 s, R3.1) et la persistance en File_OCR sont gérés par le
/// [ExpenseOcrController], pas par cette interface.
// ignore: one_member_abstracts
abstract class ReceiptOcrService {
  /// Tente d'extraire le montant et le fournisseur du Recu [capture].
  ///
  /// Peut lever (réseau, serveur) ou être lente : le contrôleur encadre l'appel
  /// d'un délai de 30 s (R3.1) et gère l'échec par une conservation en File_OCR
  /// pour rejeu (R3.6).
  Future<ReceiptOcrExtraction> extract(OcrReceiptCapture capture);
}

/// ExpenseOcrController — orchestrateur du **pré-remplissage par OCR** d'une
/// Depense à partir d'un Recu (R3), câblé à la File_OCR persistante (R20).
///
/// ## Parcours (offline-first, jamais bloquant)
/// 1. Validation de format/taille du Recu (R3.7) : un Recu rejeté n'amorce
///    aucun brouillon, message FR.
/// 2. Mise en File_OCR persistante (R20.1) : la demande survit à la fermeture
///    de l'app et sera rejouée à la détection réseau.
/// 3. **Hors réseau** (R3.4) : la demande reste en file, un message FR non
///    bloquant informe que l'extraction sera faite au retour du réseau ; aucun
///    écran de chargement réseau.
/// 4. **En ligne** : appel du [ReceiptOcrService] borné à 30 s (R3.1) :
///    - montant + fournisseur extraits ⇒ Brouillon_Depense pré-rempli
///      ([ExpenseOcrMapper]) et **retrait** de la file (R20.3) ;
///    - aucun montant (R3.5) ⇒ Brouillon_Depense avec montant « à compléter »,
///      demande **conservée** pour rejeu (R20.4) ;
///    - timeout 30 s ou erreur (R3.6) ⇒ Brouillon_Depense « à compléter »,
///      demande **conservée** pour rejeu (R20.4), message FR, saisie manuelle
///      non bloquée.
///
/// Dans tous les cas exploitables, le Brouillon_Depense vit **en mémoire**
/// (R2.7) et exige une **confirmation explicite** ([confirm]) avant persistance
/// (R3.8). Le contrôleur ne lève jamais.
class ExpenseOcrController extends ExpenseEntryController {
  /// Construit l'orchestrateur OCR.
  ExpenseOcrController({
    required super.repository,
    required super.scopeOf,
    required super.defaultCurrency,
    required ReceiptOcrService ocrService,
    required OcrQueueRepository ocrQueue,
    ReceiptValidator receiptValidator = const ReceiptValidator(),
    ExpenseOcrMapper ocrMapper = const ExpenseOcrMapper(),
    String Function()? idGenerator,
  })  : _ocrService = ocrService,
        _ocrQueue = ocrQueue,
        _receiptValidator = receiptValidator,
        _ocrMapper = ocrMapper,
        _idGenerator = idGenerator ?? (() => const Uuid().v4());

  final ReceiptOcrService _ocrService;
  final OcrQueueRepository _ocrQueue;
  final ReceiptValidator _receiptValidator;
  final ExpenseOcrMapper _ocrMapper;
  final String Function() _idGenerator;

  /// Délai d'attente maximal d'une extraction OCR en ligne (R3.1).
  static const Duration ocrTimeout = Duration(seconds: 30);

  /// Message FR affiché hors réseau (extraction différée, R3.4).
  static const String offlineQueuedMessage =
      'Pas de connexion : l’extraction du reçu sera effectuée '
      'automatiquement dès le retour du réseau.';

  /// Message FR affiché sur timeout/erreur OCR (rejeu + saisie manuelle, R3.6).
  static const String retryQueuedMessage =
      'L’extraction du reçu n’a pas abouti et sera réessayée. '
      'Vous pouvez saisir le montant et le fournisseur manuellement.';

  /// Message FR affiché lorsqu'aucun montant n'est extrait (saisie manuelle,
  /// R3.5).
  static const String noAmountMessage =
      'Aucun montant détecté sur le reçu. Veuillez saisir le montant.';

  /// Message FR affiché lorsque la portée d'isolation est incomplète.
  static const String noActiveStoreMessage =
      'Sélectionnez d’abord une boutique avant de photographier un reçu.';

  /// Capture un Recu et amorce le pré-remplissage par OCR (R3).
  ///
  /// [online] reflète la disponibilité réseau au moment de la capture. Ne lève
  /// jamais : toute issue (rejet de format, hors réseau, timeout, erreur,
  /// absence de montant) est exprimée par l'état et un message FR non bloquant.
  Future<void> captureReceipt(
    OcrReceiptCapture capture, {
    required bool online,
  }) async {
    final scope = currentScope();

    // Portée d'isolation requise : chaque demande OCR porte tenant + store
    // (R20.5). Sans Boutique_Active, on n'enfile rien et on informe (R3.4 esprit
    // offline-first : message non bloquant).
    if (!scope.isStoreScoped) {
      state = const ExpenseEntryState(message: noActiveStoreMessage);
      return;
    }

    // 1. Validation de format/taille du Recu (R3.7) : un rejet n'amorce AUCUN
    // brouillon ni aucune demande OCR.
    final validation = _receiptValidator.validate(
      sizeBytes: capture.sizeBytes,
      mimeTypeOrExtension: capture.mimeTypeOrExtension,
    );
    if (!validation.isValid) {
      state = ExpenseEntryState(message: validation.errorMessage);
      return;
    }

    // 2. Mise en File_OCR persistante (R20.1) : la demande survit à la fermeture
    // de l'app et sera rejouée à la détection réseau.
    final request = OcrRequest(
      id: _idGenerator(),
      tenantId: scope.tenantId,
      storeId: scope.storeId,
      kind: OcrKind.receipt,
      localImagePath: capture.localImagePath,
      createdAt: DateTime.now().toUtc(),
    );
    await _ocrQueue.enqueue(request);

    // 3. Hors réseau (R3.4) : demande conservée en file, message FR non
    // bloquant, aucun écran de chargement réseau.
    if (!online) {
      state = const ExpenseEntryState(
        phase: ExpenseEntryPhase.offlineQueued,
        message: offlineQueuedMessage,
      );
      return;
    }

    // 4. En ligne : extraction bornée à 30 s (R3.1).
    state = const ExpenseEntryState(phase: ExpenseEntryPhase.working);
    ReceiptOcrExtraction extraction;
    try {
      extraction = await _ocrService.extract(capture).timeout(ocrTimeout);
    } on Object {
      // Timeout (R3.1) ou erreur (R3.6) : demande CONSERVÉE pour rejeu (R20.4),
      // brouillon « à compléter » pour ne pas bloquer la saisie manuelle.
      setDraft(
        _ocrMapper.map(
          amountMinor: null,
          supplier: null,
          defaultCurrency: defaultCurrency,
        ),
        message: retryQueuedMessage,
      );
      return;
    }

    if (!extraction.hasAmount) {
      // Aucun montant exploitable (R3.5) : demande CONSERVÉE pour rejeu (R20.4),
      // brouillon avec montant « à compléter », saisie manuelle possible.
      setDraft(
        _ocrMapper.map(
          amountMinor: null,
          supplier: extraction.supplier,
          defaultCurrency: defaultCurrency,
        ),
        message: noAmountMessage,
      );
      return;
    }

    // Montant extrait : Brouillon_Depense pré-rempli (R3.2/R3.3) et retrait de
    // la file (succès, R20.3).
    await _ocrQueue.markProcessed(request.id);
    setDraft(
      _ocrMapper.map(
        amountMinor: extraction.amountMinor,
        supplier: extraction.supplier,
        defaultCurrency: defaultCurrency,
      ),
    );
  }
}

/// Provider du [ReceiptOcrService] d'extraction de Recu (montant + fournisseur).
///
/// **Doit être surchargé à l'amorçage de l'app** par l'implémentation HTTP
/// adossée au Backend (Service_OCR), au même titre que les autres seams réseau.
/// Laisser ce provider non surchargé est une erreur de configuration : on lève
/// explicitement plutôt que d'appeler un service inexistant.
final receiptOcrServiceProvider = Provider<ReceiptOcrService>(
  (ref) => throw UnimplementedError(
    'receiptOcrServiceProvider doit être surchargé à l’amorçage (bootstrap) '
    'avec une implémentation adossée au Service_OCR du Backend.',
  ),
);

/// Provider du [ExpenseOcrController] (pré-remplissage OCR). `autoDispose` : le
/// brouillon en mémoire est libéré en quittant l'écran (R2.7).
final expenseOcrControllerProvider =
    StateNotifierProvider.autoDispose<ExpenseOcrController, ExpenseEntryState>(
  (ref) => ExpenseOcrController(
    repository: ref.watch(expenseRepositoryProvider),
    scopeOf: () => ref.read(tenantScopeProvider),
    defaultCurrency: ref.watch(expenseDefaultCurrencyProvider),
    ocrService: ref.watch(receiptOcrServiceProvider),
    ocrQueue: ref.watch(ocrQueueRepositoryProvider),
  ),
);
