import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/mic_permission_service.dart';
import '../data/product_resolver.dart';
import '../data/stt_provider.dart';
import '../data/tts_provider.dart';
import '../domain/phonetic_suggester.dart';
import '../domain/sale_draft.dart';
import '../domain/sale_draft_builder.dart';
import '../domain/summary_text.dart';
import '../domain/voice_intent.dart';
import 'voice_first_state.dart';

/// VoiceFirstController — orchestrateur **unique** du flux voice-first de cette
/// spec (`mobile-voice-first-ui`).
///
/// > Coexistence : distinct de `VoiceSaleController`/`VoiceSaleState` (suite
/// > marchand / POS, `voice_sale_controller.dart`). Ce contrôleur-ci pilote la
/// > capture **mono-ligne** « parler pour vendre » et son état
/// > [VoiceFirstState].
///
/// ## Chaîne orchestrée
/// `permission → capture (STT) → construction du Brouillon_Vente → confirmation`.
/// Les effets de bord (permission, STT, TTS) sont masqués derrière des
/// interfaces injectables ([MicPermissionService], [SttProvider],
/// [TtsProvider]) ; la logique pure ([IntentRecognizer], [SaleDraftBuilder],
/// [buildSaleSummarySpeech]) est réutilisée sans duplication.
///
/// ## Invariant de sûreté (R3.7, R6.6)
/// Une vente n'est **jamais** marquée validée et **rien** n'est persisté sans
/// une confirmation **explicite** — soit [confirm] (tactile), soit un
/// [VoiceIntent.confirmer] reconnu via [onConfirmationTranscript] (vocal). Cette
/// spec ne persiste **rien** : le Brouillon_Vente vit en mémoire uniquement. Le
/// seul point de sortie de validation est le rappel optionnel [_onSaleConfirmed]
/// (point d'extension R10), invoqué exclusivement depuis [confirm].
///
/// ## Robustesse
/// Toute exception STT/TTS est **capturée** et convertie en message utilisateur
/// français ; elle ne remonte jamais en crash. Aucune valeur de token n'est
/// jamais exposée (R9.3). Aucun appel réseau bloquant (offline-first, R2.4).
class VoiceFirstController extends StateNotifier<VoiceFirstState> {
  /// Construit l'orchestrateur voice-first.
  ///
  /// [productResolver] (défaut [UnresolvedProductResolver]) est le point
  /// d'extension de résolution produit (R10) ; il alimente le
  /// [SaleDraftBuilder] qui n'est créé en interne que si [draftBuilder] n'est
  /// pas fourni. [onSaleConfirmed] est le rappel **optionnel** invoqué
  /// uniquement sur confirmation explicite (extension persistance/validation,
  /// R10) — il reste `null` dans le périmètre de cette spec.
  VoiceFirstController({
    required SttProvider stt,
    required TtsProvider tts,
    required MicPermissionService permissionService,
    ProductResolver productResolver = const UnresolvedProductResolver(),
    IntentRecognizer intentRecognizer = const IntentRecognizer(),
    SaleDraftBuilder? draftBuilder,
    PhoneticSuggester? phoneticSuggester,
    void Function(SaleDraft draft)? onSaleConfirmed,
  })  : _stt = stt,
        _tts = tts,
        _permissionService = permissionService,
        _intentRecognizer = intentRecognizer,
        _draftBuilder =
            draftBuilder ?? SaleDraftBuilder(productResolver: productResolver),
        _phoneticSuggester = phoneticSuggester ?? FuzzyPhoneticSuggester(),
        _onSaleConfirmed = onSaleConfirmed,
        super(const VoiceFirstState());

  final SttProvider _stt;
  final TtsProvider _tts;
  final MicPermissionService _permissionService;
  final IntentRecognizer _intentRecognizer;
  final SaleDraftBuilder _draftBuilder;
  final PhoneticSuggester _phoneticSuggester;
  final void Function(SaleDraft draft)? _onSaleConfirmed;

  /// Abonnement à la session d'écoute STT en cours (annulé à l'arrêt/dispose).
  // Annulé systématiquement via `_cancelListening()` (appelé par `dispose`,
  // `cancel`, `correct`, et avant toute nouvelle session) : le lint heuristique
  // ne suit pas l'indirection.
  // ignore: cancel_subscriptions
  StreamSubscription<TranscriptEvent>? _sttSub;

  // --- Messages français (jamais de « connexion requise », jamais de token) --

  /// Permission micro refusée — propose l'accès aux réglages (R2.2).
  static const String permissionMessage =
      'Le microphone est nécessaire pour vendre à la voix. '
      'Ouvrez les réglages pour autoriser l’accès.';

  /// Reconnaissance vocale indisponible sur l'appareil (R2.5).
  static const String sttUnavailableMessage =
      'La reconnaissance vocale n’est pas disponible sur cet appareil. '
      'Les autres fonctions restent accessibles.';

  /// Dictée vide / non comprise — invite à recommencer (R3.6).
  static const String emptyTranscriptMessage =
      'Je n’ai pas compris, réessayez.';

  /// Échec inattendu de la capture vocale — dégradation gracieuse.
  static const String captureErrorMessage =
      'La dictée vocale a rencontré un problème. Réessayez.';

  /// Aide listant les commandes vocales disponibles dans la popup (R6.5).
  static const String voiceCommandsHelpMessage =
      'Dites : « confirmer », « annuler » ou « corriger ».';

  /// Confirmation explicite exigée après une `Correction_STT` (R19.7) : le
  /// brouillon corrigé n'est jamais persisté sans un appui sur « Confirmer ».
  static const String correctionConfirmationMessage =
      'Champ corrigé. Confirmez pour valider.';

  /// Clés des champs du Brouillon_Vente corrigeables par `Correction_STT`
  /// (R19.1) : produit (suggestions phonétiques), quantité et prix unitaire
  /// (redictée numérique).
  static const Set<String> correctableFieldKeys = {
    'productName',
    'quantity',
    'unitPriceMinor',
  };

  // --- Sélection de la langue de reconnaissance (R3.4/R3.5) ------------------

  /// Sélectionne la langue de reconnaissance appliquée à la **prochaine**
  /// session de capture (R3.5). Défaut `fr-FR` (R3.4). Sans effet sur une
  /// session déjà active.
  void setRecognitionLocale(String localeId) {
    final id = localeId.trim().isEmpty ? kDefaultSttLocaleId : localeId.trim();
    state = state.copyWith(recognitionLocale: id);
  }

  // --- Capture ---------------------------------------------------------------

  /// Démarre la capture vocale (R1.4, R2.1, R3) : demande la Permission_Micro
  /// si besoin, vérifie la disponibilité du STT, puis écoute la dictée.
  ///
  /// Réinitialise tout brouillon précédent (nouvelle vente).
  Future<void> startCapture() async {
    state = state.copyWith(
      draft: null,
      partialTranscript: '',
      userMessage: null,
      correctingField: null,
      awaitingCorrectionConfirmation: false,
    );
    await _beginListeningSession();
  }

  /// Texte partiel reçu pendant l'écoute : reflète **exactement** la dernière
  /// valeur partielle émise par le [SttProvider] (R3.1, Property 5).
  void onPartialTranscript(String transcript) {
    if (state.phase != CapturePhase.ecoute) return;
    state = state.copyWith(partialTranscript: transcript);
  }

  /// Transcription finalisée (R3.2) : construit le Brouillon_Vente (R3.3) et
  /// ouvre la confirmation, ou revient à l'accueil si la dictée est vide (R3.6).
  Future<void> onFinalTranscript(String transcript) async {
    await _cancelListening();

    // Redictée ciblée d'un seul champ (Correction_STT, R19.4) : seul ce champ
    // est remplacé, le reste du brouillon est conservé.
    final correctingField = state.correctingField;
    if (correctingField != null) {
      _applyFieldRedictation(correctingField, transcript);
      return;
    }

    SaleDraft? draft;
    try {
      draft = _draftBuilder.build(transcript);
    } catch (_) {
      // Une dictée incohérente ne doit jamais faire crasher l'UI.
      draft = null;
    }

    if (draft == null) {
      // Transcription vide / blanche : aucun brouillon, retour à l'accueil (R3.6).
      state = state.copyWith(
        phase: CapturePhase.repos,
        draft: null,
        partialTranscript: '',
        userMessage: emptyTranscriptMessage,
      );
      return;
    }

    state = state.copyWith(
      phase: CapturePhase.confirmation,
      draft: draft,
      partialTranscript: '',
      userMessage: null,
    );
    await _speakSummary(draft);
  }

  // --- Confirmation / annulation / correction --------------------------------

  /// Confirmation **tactile** (R4.4) — équivalente à la confirmation vocale
  /// (R6.2). Valide le Brouillon_Vente courant et revient à l'accueil.
  ///
  /// Point unique de validation : invoque le rappel [_onSaleConfirmed] (R10)
  /// uniquement ici. Sans brouillon, l'appel est ignoré (R6.6).
  void confirm() {
    final draft = state.draft;
    if (draft == null) return;
    unawaited(_stopTts());
    // Validation explicite : seul point d'invocation du rappel (R3.7/R6.6).
    _onSaleConfirmed?.call(draft);
    state = state.copyWith(
      phase: CapturePhase.repos,
      draft: null,
      partialTranscript: '',
      userMessage: null,
      correctingField: null,
      awaitingCorrectionConfirmation: false,
    );
  }

  /// Annulation **tactile** (R4.5) — équivalente à l'annulation vocale (R6.3).
  /// Abandonne le brouillon sans aucune trace et revient à l'accueil.
  void cancel() {
    unawaited(_stopTts());
    unawaited(_cancelListening());
    state = state.copyWith(
      phase: CapturePhase.repos,
      draft: null,
      partialTranscript: '',
      userMessage: null,
      correctingField: null,
      awaitingCorrectionConfirmation: false,
    );
  }

  /// Correction vocale/tactile (R6.4) : relance la dictée tout en **conservant**
  /// la Popup_Confirmation (le brouillon courant reste affiché jusqu'à
  /// l'obtention d'un nouveau Brouillon_Vente).
  Future<void> correct() async {
    await _stopTts();
    // Conserve `draft` : la popup reste ouverte pendant la re-dictée (R6.4).
    // Redictée **complète** : aucun champ ciblé.
    state = state.copyWith(
      partialTranscript: '',
      userMessage: null,
      correctingField: null,
    );
    await _beginListeningSession(keepDraft: true);
  }

  // --- Correction_STT par champ (R19) ---------------------------------------

  /// Propose les `Suggestion_Proche` phonétiques/floues pour le champ
  /// [fieldKey] du Brouillon_Vente courant (R19.2).
  ///
  /// Seul le champ **produit** porte des suggestions de `Catalogue` ; les
  /// champs numériques (quantité, prix unitaire) renvoient une liste vide et se
  /// corrigent par redictée ([correctField], R19.4). Retourne une liste vide en
  /// l'absence de brouillon.
  List<SuggestionProche> suggestionsFor(String fieldKey) {
    final draft = state.draft;
    if (draft == null) return const [];
    if (fieldKey != 'productName') return const [];
    final current = draft.productName.valueOrNull;
    if (current == null || current.trim().isEmpty) return const [];
    return _phoneticSuggester.suggest(current, SuggestionDomain.product);
  }

  /// Applique une [SuggestionProche] touchée sur le champ [fieldKey] : remplace
  /// la valeur du champ et **met à jour le récapitulatif** (R19.5), sans rien
  /// persister. Une confirmation explicite reste exigée ensuite (R19.7).
  void applySuggestion(String fieldKey, SuggestionProche suggestion) {
    final draft = state.draft;
    if (draft == null) return;
    if (fieldKey != 'productName') return;
    final updated = draft.copyWith(
      productName: DraftField<String>.present(suggestion.value),
      productResolved: true,
    );
    state = state.copyWith(
      draft: updated,
      correctingField: null,
      awaitingCorrectionConfirmation: true,
      userMessage: correctionConfirmationMessage,
    );
    unawaited(_speakSummary(updated));
  }

  /// Démarre la **redictée d'un seul champ** [fieldKey] (R19.4) sans relancer
  /// toute la dictée : la Popup_Confirmation reste ouverte (le brouillon
  /// courant est conservé) et seule la valeur de ce champ sera remplacée à la
  /// finalisation. Sans brouillon ou champ non corrigeable, l'appel est ignoré.
  Future<void> correctField(String fieldKey) async {
    if (state.draft == null) return;
    if (!correctableFieldKeys.contains(fieldKey)) return;
    await _stopTts();
    state = state.copyWith(
      partialTranscript: '',
      userMessage: null,
      correctingField: fieldKey,
    );
    await _beginListeningSession(keepDraft: true);
  }

  /// Remplace **uniquement** le champ [fieldKey] du brouillon courant à partir
  /// de [transcript] (R19.4/R19.5) puis met à jour le récapitulatif et exige
  /// une confirmation explicite (R19.7). Les champs numériques sont réanalysés
  /// via le [SaleDraftBuilder] ; une redictée numérique vide laisse le champ
  /// inchangé.
  void _applyFieldRedictation(String fieldKey, String transcript) {
    final current = state.draft;
    if (current == null) {
      state = state.copyWith(
        phase: CapturePhase.confirmation,
        correctingField: null,
        partialTranscript: '',
      );
      return;
    }

    var updated = current;
    SaleDraft? parsed;
    try {
      parsed = _draftBuilder.build(transcript);
    } catch (_) {
      parsed = null;
    }

    switch (fieldKey) {
      case 'productName':
        final name = transcript.trim();
        updated = current.copyWith(
          productName: name.isEmpty
              ? const DraftField<String>.missing()
              : DraftField<String>.present(name),
          // Une redictée produit repart « non résolue » jusqu'à résolution.
          productResolved: name.isEmpty && current.productResolved,
        );
      case 'quantity':
        final qty = parsed?.quantity;
        if (qty != null && qty.isPresent) {
          updated = current.copyWith(quantity: qty);
        }
      case 'unitPriceMinor':
        final price = parsed?.unitPriceMinor;
        if (price != null && price.isPresent) {
          updated = current.copyWith(unitPriceMinor: price);
        }
    }

    state = state.copyWith(
      phase: CapturePhase.confirmation,
      draft: updated,
      correctingField: null,
      awaitingCorrectionConfirmation: true,
      partialTranscript: '',
      userMessage: correctionConfirmationMessage,
    );
    unawaited(_speakSummary(updated));
  }

  /// Relance la relecture vocale du récapitulatif (R5.4). Le contrôle reste
  /// présent même si la synthèse est indisponible : l'appel dégrade alors
  /// gracieusement en positionnant `ttsUnavailable` (R5.5), sans erreur.
  Future<void> replaySummary() async {
    final draft = state.draft;
    if (draft == null) return;
    await _speakSummary(draft);
  }

  /// Transcription reçue **pendant la Popup_Confirmation** : mappe l'Intent_Vocal
  /// reconnu sur l'action tactile équivalente (R6.1/6.2/6.3/6.4).
  ///
  /// `aucun` (R6.5) laisse l'état strictement inchangé et affiche une aide
  /// française listant les commandes disponibles (Property 2).
  void onConfirmationTranscript(String transcript) {
    if (state.draft == null) return;
    final intent = _intentRecognizer.recognize(transcript);
    switch (intent) {
      case VoiceIntent.confirmer:
        confirm();
      case VoiceIntent.annuler:
        cancel();
      case VoiceIntent.corriger:
        unawaited(correct());
      case VoiceIntent.aucun:
        // Aucune commande reconnue : état (brouillon + phase) inchangé, on se
        // contente d'afficher l'aide (R6.5).
        state = state.copyWith(userMessage: voiceCommandsHelpMessage);
    }
  }

  /// Ouvre les réglages système pour autoriser le micro (R2.2). Délègue au
  /// [MicPermissionService] sans connaître l'implémentation.
  Future<void> openMicSettings() => _permissionService.openSettings();

  // --- Internes --------------------------------------------------------------

  /// Démarre une session d'écoute : permission → disponibilité → abonnement.
  ///
  /// [keepDraft] conserve le brouillon courant (cas correction, R6.4) ; sinon
  /// la phase d'écoute remplace la confirmation.
  Future<void> _beginListeningSession({bool keepDraft = false}) async {
    MicPermissionStatus status;
    try {
      status = await _permissionService.ensureGranted();
    } catch (_) {
      state = state.copyWith(
        phase: keepDraft ? CapturePhase.confirmation : CapturePhase.repos,
        userMessage: permissionMessage,
      );
      return;
    }
    if (status != MicPermissionStatus.granted) {
      // Permission refusée : message FR + accès réglages (R2.2). Pas de capture.
      state = state.copyWith(
        phase: keepDraft ? CapturePhase.confirmation : CapturePhase.repos,
        userMessage: permissionMessage,
      );
      return;
    }

    bool available;
    try {
      available = await _stt.isAvailable();
    } catch (_) {
      available = false;
    }
    if (!available) {
      // STT indisponible (R2.5) : signalé, autres fonctions conservées.
      state = state.copyWith(
        phase: CapturePhase.indisponible,
        sttUnavailable: true,
        userMessage: sttUnavailableMessage,
      );
      return;
    }

    state = state.copyWith(
      phase: CapturePhase.ecoute,
      sttUnavailable: false,
      partialTranscript: '',
      userMessage: null,
    );
    await _subscribeToStt();
  }

  /// S'abonne au flux STT avec la langue de reconnaissance sélectionnée
  /// (R3.4/R3.5, Property 7) et route les événements partiels/finaux.
  Future<void> _subscribeToStt() async {
    await _cancelListening();
    try {
      _sttSub = _stt
          .listen(
            localeId: state.recognitionLocale,
            pauseFor: kDefaultSttPauseFor,
          )
          .listen(
            _onTranscriptEvent,
            onError: (Object _) => _handleCaptureFailure(),
            cancelOnError: true,
          );
    } catch (_) {
      _handleCaptureFailure();
    }
  }

  void _onTranscriptEvent(TranscriptEvent event) {
    if (event.isFinal) {
      unawaited(onFinalTranscript(event.transcript));
    } else {
      onPartialTranscript(event.transcript);
    }
  }

  void _handleCaptureFailure() {
    unawaited(_cancelListening());
    state = state.copyWith(
      phase: CapturePhase.repos,
      partialTranscript: '',
      userMessage: captureErrorMessage,
    );
  }

  /// Relit le récapitulatif via le [TtsProvider], en capturant toute défaillance
  /// (R5.5) : la popup reste affichée, jamais d'erreur bloquante.
  Future<void> _speakSummary(SaleDraft draft) async {
    try {
      final available = await _tts.isAvailable();
      if (!available) {
        state = state.copyWith(ttsUnavailable: true);
        return;
      }
      state = state.copyWith(ttsUnavailable: false);
      await _tts.speak(
        buildSaleSummarySpeech(draft),
        localeId: state.recognitionLocale,
      );
    } catch (_) {
      // Toute exception TTS est non bloquante (R5.5) : on signale seulement.
      state = state.copyWith(ttsUnavailable: true);
    }
  }

  /// Interrompt tout énoncé TTS en cours (R5.3), sans jamais crasher.
  Future<void> _stopTts() async {
    try {
      await _tts.stop();
    } catch (_) {
      // Ignorer : l'arrêt du TTS ne doit jamais bloquer le flux.
    }
  }

  /// Annule l'abonnement STT courant (et arrête le moteur), sans crasher.
  Future<void> _cancelListening() async {
    final sub = _sttSub;
    _sttSub = null;
    if (sub != null) {
      await sub.cancel();
    }
    try {
      await _stt.stop();
    } catch (_) {
      // Ignorer : l'arrêt du STT ne doit jamais bloquer le flux.
    }
  }

  @override
  void dispose() {
    unawaited(_cancelListening());
    unawaited(_stopTts());
    super.dispose();
  }
}

// --- Providers Riverpod (noms distincts pour coexister avec la suite POS) -----

/// Fournit le [SttProvider] voice-first (reconnaissance **sur l'appareil**,
/// privacy-by-design). Nom distinct de `sttServiceProvider` (suite POS).
final voiceFirstSttProvider = Provider<SttProvider>(
  (ref) => SpeechToTextSttProvider(),
);

/// Fournit le [TtsProvider] voice-first (synthèse **sur l'appareil**).
final voiceFirstTtsProvider = Provider<TtsProvider>(
  (ref) => FlutterTtsProvider(),
);

/// Fournit le [MicPermissionService] voice-first.
final voiceFirstMicPermissionProvider = Provider<MicPermissionService>(
  (ref) => SpeechToTextMicPermissionService(),
);

/// Fournit le [ProductResolver] voice-first (défaut : ne résout rien, ne
/// persiste pas, n'appelle pas le réseau — point d'extension R10).
final voiceFirstProductResolverProvider = Provider<ProductResolver>(
  (ref) => const UnresolvedProductResolver(),
);

/// Fournit le [PhoneticSuggester] de la `Correction_STT` (R19.2/R19.3). Défaut :
/// [FuzzyPhoneticSuggester] avec un `Catalogue` vide tant qu'aucune source de
/// produits de la Boutique_Active n'est branchée (R10.3). Substituable (tests,
/// câblage du catalogue réel).
final voiceFirstPhoneticSuggesterProvider = Provider<PhoneticSuggester>(
  (ref) => FuzzyPhoneticSuggester(),
);

/// Contrôleur voice-first (couche `application`). Nom distinct de
/// `voiceSaleControllerProvider` (suite POS) pour la coexistence. `autoDispose`
/// pour libérer les moteurs vocaux en quittant l'écran.
final voiceFirstControllerProvider =
    StateNotifierProvider.autoDispose<VoiceFirstController, VoiceFirstState>(
  (ref) => VoiceFirstController(
    stt: ref.watch(voiceFirstSttProvider),
    tts: ref.watch(voiceFirstTtsProvider),
    permissionService: ref.watch(voiceFirstMicPermissionProvider),
    productResolver: ref.watch(voiceFirstProductResolverProvider),
    phoneticSuggester: ref.watch(voiceFirstPhoneticSuggesterProvider),
  ),
);
