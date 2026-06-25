import 'dart:async';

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
import 'package:opaysbiz/features/voice_sale/presentation/voice_first_home_screen.dart';

/// Test d'intégration **bout-en-bout** — flux voice-first « parler → confirmer
/// → retour accueil » de la spec `mobile-voice-first-ui` (tâche 10.2).
///
/// Couvre R2.3 : la capture et la transcription vocales se réalisent **sans
/// aucune dépendance réseau**. Le parcours complet est exécuté avec des fakes
/// purs (STT/TTS/permission) et le `UnresolvedProductResolver` par défaut ;
/// **aucun `ApiClient` n'est importé ni injecté** dans cet arbre de widgets, ce
/// qui démontre qu'aucun appel réseau n'est requis pour vendre à la voix.
///
/// Placé sous `test/` (et non `integration_test/`) afin de s'exécuter **sans
/// appareil**, en mode headless, avec `flutter test`.
///
/// ## Parcours vérifié
/// 1. Tap sur le Bouton_Micro → démarre la capture (permission accordée, STT
///    disponible) ;
/// 2. le fake STT émet un partiel puis un final
///    `« 3 robes à 5000 francs »` → construction du Brouillon_Vente ;
/// 3. phase `confirmation` → la `ConfirmationSheet` affiche produit / quantité /
///    prix unitaire / total ;
/// 4. confirmation **tactile** → le rappel `onSaleConfirmed` est invoqué
///    **une seule fois** avec le brouillon, et l'état revient à
///    `CapturePhase.repos` (retour à l'Ecran_Accueil).

// --- Fakes purs (aucun plugin, aucun matériel, aucun réseau) -----------------

/// Faux STT **offline** : disponible, et dont la session d'écoute émet un
/// événement partiel puis l'événement final attendu. Aucune E/S réseau.
class _ScriptedStt implements SttProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) async* {
    // Partiel (retour visuel temps réel, R3.1) puis final (R3.2).
    yield const TranscriptEvent.partial('3 robes');
    yield const TranscriptEvent.finalized('3 robes à 5000 francs');
  }

  @override
  Future<void> stop() async {}
}

/// Faux TTS inerte : disponible, énoncé no-op (aucun son, aucun réseau).
class _NoopTts implements TtsProvider {
  int speakCalls = 0;

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {
    speakCalls++;
  }

  @override
  Future<void> stop() async {}
}

/// Faux service de permission : micro toujours accordé (offline, R2.1).
class _GrantedPermission implements MicPermissionService {
  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Harnais de **câblage** : monte l'Ecran_Accueil voice-first et la
/// Popup_Confirmation sur le **même** `voiceFirstControllerProvider`. La surface
/// affichée suit la phase de l'état — accueil au repos / pendant l'écoute, puis
/// `ConfirmationSheet` en phase de confirmation —, ce qui rend observable le
/// « retour accueil » après confirmation, sans aucune navigation réseau.
class _VoiceFirstFlowHarness extends ConsumerWidget {
  const _VoiceFirstFlowHarness();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final phase =
        ref.watch(voiceFirstControllerProvider.select((s) => s.phase));
    if (phase == CapturePhase.confirmation) {
      return const Scaffold(
        body: SafeArea(
          child: SingleChildScrollView(child: ConfirmationSheet()),
        ),
      );
    }
    return const VoiceFirstHomeScreen();
  }
}

String _textDataOf(WidgetTester tester, Key key) =>
    tester.widget<Text>(find.byKey(key)).data!;

void main() {
  testWidgets(
    'parler → confirmer → retour accueil, 100% hors-ligne (sans ApiClient) '
    '(R2.3)',
    (tester) async {
      // --- Espions et fakes ---------------------------------------------------
      final stt = _ScriptedStt();
      final tts = _NoopTts();
      final permission = _GrantedPermission();

      var confirmedCount = 0;
      SaleDraft? confirmedDraft;

      // Capture l'instance réelle du contrôleur pour inspecter son état final.
      late VoiceFirstController controller;

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            // On surcharge le provider du contrôleur pour injecter les fakes et
            // un espion `onSaleConfirmed` — AUCUN ApiClient n'intervient (R2.3).
            voiceFirstControllerProvider.overrideWith((ref) {
              // `productResolver` non fourni ⇒ `UnresolvedProductResolver` par
              // défaut (point d'extension R10, sans réseau ni persistance).
              return controller = VoiceFirstController(
                stt: stt,
                tts: tts,
                permissionService: permission,
                onSaleConfirmed: (draft) {
                  confirmedCount++;
                  confirmedDraft = draft;
                },
              );
            }),
          ],
          child: MaterialApp(
            theme: VoiceFirstTheme.light,
            home: const _VoiceFirstFlowHarness(),
          ),
        ),
      );
      await tester.pump();

      // État initial : Ecran_Accueil au repos, Bouton_Micro présent.
      expect(find.byKey(const Key('mic_button')), findsOneWidget);
      expect(controller.state.phase, CapturePhase.repos);

      // --- 1) Parler : tap micro → capture → dictée → brouillon --------------
      final stopwatch = Stopwatch()..start();
      await tester.tap(find.byKey(const Key('mic_button')));

      // Flush du pipeline asynchrone (permission → disponibilité → abonnement
      // STT → partiel → final → construction du brouillon → confirmation).
      // `pump` répété (jamais `pumpAndSettle` : le ListeningIndicator anime en
      // boucle pendant la phase d'écoute).
      for (var i = 0;
          i < 50 && controller.state.phase != CapturePhase.confirmation;
          i++) {
        await tester.pump(const Duration(milliseconds: 10));
      }

      // --- 2) Confirmation : la popup affiche le récapitulatif (R4.2) --------
      expect(
        controller.state.phase,
        CapturePhase.confirmation,
        reason: 'le flux aurait dû atteindre la phase de confirmation',
      );
      await tester.pump(); // construit la ConfirmationSheet

      expect(find.byKey(const Key('confirmation_sheet')), findsOneWidget);
      // Produit, quantité, prix unitaire et total sont rendus.
      expect(
        _textDataOf(tester, const Key('summary_value_productName')),
        'robes',
      );
      expect(_textDataOf(tester, const Key('summary_value_quantity')), '3');
      // 5000 francs (CDF, 2 décimales) → 500000 unités mineures.
      expect(
        _textDataOf(tester, const Key('summary_value_unitPriceMinor')),
        formatMoney(500000, Currency.cdf),
      );
      // Total = 3 × 500000 = 1 500 000 unités mineures.
      expect(
        _textDataOf(tester, const Key('summary_value_totalMinor')),
        formatMoney(1500000, Currency.cdf),
      );
      // Aucun champ « à compléter » : le brouillon est complet.
      expect(find.text(kSummaryMissingLabel), findsNothing);

      // Pas encore validé tant que la confirmation explicite n'a pas eu lieu.
      expect(confirmedCount, 0);

      // --- 3) Confirmer (tactile) → validation + retour accueil --------------
      await tester.tap(find.byKey(const Key('confirm_button')));
      await tester.pump(); // confirm() → phase repos → reconstruit l'accueil
      stopwatch.stop();

      // `onSaleConfirmed` invoqué exactement une fois avec le brouillon dicté.
      expect(confirmedCount, 1);
      expect(confirmedDraft, isNotNull);
      expect(confirmedDraft!.productName.valueOrNull, 'robes');
      expect(confirmedDraft!.quantity.valueOrNull, 3);
      expect(confirmedDraft!.unitPriceMinor.valueOrNull, 500000);
      expect(confirmedDraft!.totalMinor.valueOrNull, 1500000);

      // Retour à l'Ecran_Accueil (R… « retour accueil ») : phase repos, micro
      // de nouveau présent, popup démontée.
      expect(controller.state.phase, CapturePhase.repos);
      expect(controller.state.draft, isNull);
      expect(find.byKey(const Key('mic_button')), findsOneWidget);
      expect(find.byKey(const Key('confirmation_sheet')), findsNothing);

      // --- 4) Offline & budget de temps --------------------------------------
      // Le TTS a bien été sollicité (relecture), sans aucun réseau.
      expect(tts.speakCalls, greaterThanOrEqualTo(1));
      // Le parcours complet s'effectue largement sous un budget généreux,
      // confirmant l'absence de toute attente réseau bloquante (R2.3/R2.4).
      expect(stopwatch.elapsed, lessThan(const Duration(seconds: 10)));
    },
  );
}
