import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';
import 'package:opaysbiz/features/voice_sale/presentation/confirmation_sheet.dart';

/// Widget tests — Popup_Confirmation voice-first (`ConfirmationSheet`) de la
/// spec `mobile-voice-first-ui` (tâche 9.5).
///
/// Couvre, **sans exécuter aucun plugin réel** (STT/TTS/permission remplacés par
/// des fakes purs injectés via `ProviderScope`, état piloté directement), les
/// exigences :
/// - R4.3 : boutons Confirmer / Annuler / Corriger avec Cible_Tactile ≥ 48 dp ;
/// - R4.6 : montant total dans une police strictement plus grande que les
///   autres champs du récapitulatif ;
/// - R4.7 : champs non renseignés signalés « à compléter » ;
/// - R5.4 : contrôle de relecture **toujours présent**, même quand la synthèse
///   vocale est indisponible (avec indice d'indisponibilité) ;
/// - R6.1 : actions tactiles (confirmer/annuler/corriger) présentes et câblées
///   sur le contrôleur, disponibles en parallèle de la reconnaissance vocale.

// --- Fakes purs (aucun plugin, aucun réseau, aucun matériel) -----------------

/// Faux STT inerte : disponible, n'émet aucun événement.
class _NoopStt implements SttProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) =>
      const Stream<TranscriptEvent>.empty();

  @override
  Future<void> stop() async {}
}

/// Faux TTS inerte : disponible, énoncé no-op.
class _NoopTts implements TtsProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Faux service de permission : toujours accordée.
class _NoopPermission implements MicPermissionService {
  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Faux contrôleur : force un [VoiceFirstState] arbitraire pour piloter le rendu
/// de la popup et **compte** les délégations d'actions (confirm/cancel/correct/
/// replaySummary) sans exécuter aucune logique réelle ni effet de bord. La
/// relecture au montage (R5.1/5.2) est neutralisée pour rester déterministe.
class _FakeVoiceFirstController extends VoiceFirstController {
  _FakeVoiceFirstController({required VoiceFirstState initialState})
      : super(
          stt: _NoopStt(),
          tts: _NoopTts(),
          permissionService: _NoopPermission(),
        ) {
    state = initialState;
  }

  int confirmCalls = 0;
  int cancelCalls = 0;
  int correctCalls = 0;
  int replayCalls = 0;
  bool _disposed = false;

  @override
  void confirm() => confirmCalls++;

  @override
  void cancel() => cancelCalls++;

  @override
  Future<void> correct() async => correctCalls++;

  @override
  Future<void> replaySummary() async => replayCalls++;

  // Idempotent : le provider `autoDispose` et le `addTearDown` peuvent tous
  // deux déclencher la libération ; on évite le double `dispose`.
  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    super.dispose();
  }
}

// --- Fixtures de Brouillon_Vente --------------------------------------------

/// Brouillon complet : produit + quantité + prix unitaire renseignés, produit
/// résolu. Total dérivé = 3 × 5000.
SaleDraft _completeDraft() => const SaleDraft(
      productName: DraftField<String>.present('robes'),
      quantity: DraftField<int>.present(3),
      unitPriceMinor: DraftField<int>.present(5000),
      currency: Currency.cdf,
      rawTranscript: '3 robes à 5000 francs',
      productResolved: true,
    );

/// Brouillon partiel : produit et prix unitaire **manquants** (« à compléter »),
/// seule la quantité est renseignée (le total est donc manquant aussi).
SaleDraft _partialDraft() => const SaleDraft(
      productName: DraftField<String>.missing(),
      quantity: DraftField<int>.present(2),
      unitPriceMinor: DraftField<int>.missing(),
      currency: Currency.cdf,
      rawTranscript: 'deux',
      productResolved: true,
    );

/// Monte la [ConfirmationSheet] dans un arbre minimal avec le contrôleur
/// [controller] injecté. Évite le `showModalBottomSheet` (route modale) pour
/// tester directement le contenu rendu.
Future<void> _pumpSheet(
  WidgetTester tester, {
  required _FakeVoiceFirstController controller,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        voiceFirstControllerProvider.overrideWith((ref) => controller),
      ],
      child: MaterialApp(
        theme: VoiceFirstTheme.light,
        home: const Scaffold(body: ConfirmationSheet()),
      ),
    ),
  );
  // Laisse passer le post-frame callback (relecture neutralisée par le fake).
  await tester.pump();
}

double _fontSizeOf(WidgetTester tester, Key key) {
  final text = tester.widget<Text>(find.byKey(key));
  return text.style!.fontSize!;
}

String? _textDataOf(WidgetTester tester, Key key) {
  return tester.widget<Text>(find.byKey(key)).data;
}

void main() {
  group('ConfirmationSheet — cibles tactiles des boutons (R4.3)', () {
    testWidgets(
      'Confirmer / Annuler / Corriger exposent une Cible_Tactile ≥ 48 dp',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        for (final key in const [
          Key('confirm_button'),
          Key('cancel_button'),
          Key('correct_button'),
        ]) {
          expect(find.byKey(key), findsOneWidget, reason: 'bouton $key absent');
          final size = tester.getSize(find.byKey(key));
          expect(
            size.height,
            greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
            reason: 'hauteur de $key < 48 dp',
          );
          expect(
            size.width,
            greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
            reason: 'largeur de $key < 48 dp',
          );
        }
      },
    );
  });

  group('ConfirmationSheet — total plus grand que les autres champs (R4.6)', () {
    testWidgets(
      'la police du total est strictement supérieure à celle des champs',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        final totalSize =
            _fontSizeOf(tester, const Key('summary_value_totalMinor'));
        final productSize =
            _fontSizeOf(tester, const Key('summary_value_productName'));
        final quantitySize =
            _fontSizeOf(tester, const Key('summary_value_quantity'));
        final unitPriceSize =
            _fontSizeOf(tester, const Key('summary_value_unitPriceMinor'));

        expect(totalSize, greaterThan(productSize));
        expect(totalSize, greaterThan(quantitySize));
        expect(totalSize, greaterThan(unitPriceSize));
      },
    );
  });

  group('ConfirmationSheet — champs manquants « à compléter » (R4.7)', () {
    testWidgets(
      'les champs non renseignés affichent le libellé « à compléter »',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _partialDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        // Produit et prix unitaire manquants → « à compléter ».
        expect(
          _textDataOf(tester, const Key('summary_value_productName')),
          kSummaryMissingLabel,
        );
        expect(
          _textDataOf(tester, const Key('summary_value_unitPriceMinor')),
          kSummaryMissingLabel,
        );
        // Total non calculable (prix manquant) → également « à compléter ».
        expect(
          _textDataOf(tester, const Key('summary_value_totalMinor')),
          kSummaryMissingLabel,
        );
        // Le champ renseigné (quantité) n'est PAS marqué « à compléter ».
        expect(
          _textDataOf(tester, const Key('summary_value_quantity')),
          isNot(kSummaryMissingLabel),
        );
      },
    );

    testWidgets(
      'un brouillon complet n’affiche aucun « à compléter »',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        expect(find.text(kSummaryMissingLabel), findsNothing);
      },
    );
  });

  group('ConfirmationSheet — contrôle de relecture (R5.4/R5.5)', () {
    testWidgets(
      'contrôle de relecture présent et indice affiché quand TTS indisponible',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
            ttsUnavailable: true,
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        // Le contrôle de relecture reste présent même TTS indisponible (R5.4).
        expect(find.byKey(const Key('replay_button')), findsOneWidget);
        // Indice d'indisponibilité affiché (R5.5).
        expect(find.byKey(const Key('tts_unavailable_hint')), findsOneWidget);

        // Le bouton reste actionnable (relecture inopérante mais non bloquante).
        await tester.tap(find.byKey(const Key('replay_button')));
        await tester.pump();
        expect(controller.replayCalls, greaterThanOrEqualTo(1));
      },
    );

    testWidgets(
      'contrôle de relecture présent sans indice quand TTS disponible',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        expect(find.byKey(const Key('replay_button')), findsOneWidget);
        expect(find.byKey(const Key('tts_unavailable_hint')), findsNothing);
      },
    );
  });

  group('ConfirmationSheet — actions tactiles disponibles en parallèle '
      'de la voix (R6.1)', () {
    testWidgets(
      'les boutons délèguent à confirm / cancel / correct du contrôleur',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: _completeDraft(),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        await tester.tap(find.byKey(const Key('confirm_button')));
        await tester.pump();
        expect(controller.confirmCalls, 1);

        await tester.tap(find.byKey(const Key('cancel_button')));
        await tester.pump();
        expect(controller.cancelCalls, 1);

        await tester.tap(find.byKey(const Key('correct_button')));
        await tester.pump();
        expect(controller.correctCalls, 1);
      },
    );

    testWidgets(
      'produit non résolu : récapitulatif affiché sans bloquer le flux (R10.2)',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: const VoiceFirstState(
            phase: CapturePhase.confirmation,
            draft: SaleDraft(
              productName: DraftField<String>.present('truc inconnu'),
              quantity: DraftField<int>.present(1),
              unitPriceMinor: DraftField<int>.present(2000),
              currency: Currency.cdf,
              rawTranscript: 'un truc inconnu à 2000 francs',
            ),
          ),
        );
        addTearDown(controller.dispose);

        await _pumpSheet(tester, controller: controller);

        // Bandeau « non résolu » présent, et les actions restent disponibles.
        expect(
          find.byKey(const Key('unresolved_product_banner')),
          findsOneWidget,
        );
        expect(find.byKey(const Key('confirm_button')), findsOneWidget);
      },
    );
  });
}
