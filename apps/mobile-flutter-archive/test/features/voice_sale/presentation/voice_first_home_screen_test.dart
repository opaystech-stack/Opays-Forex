import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';
import 'package:opaysbiz/features/voice_sale/presentation/listening_indicator.dart';
import 'package:opaysbiz/features/voice_sale/presentation/voice_first_home_screen.dart';

/// Widget tests — Ecran_Accueil voice-first (`VoiceFirstHomeScreen`) et
/// `ListeningIndicator` de la spec `mobile-voice-first-ui` (tâche 9.2).
///
/// Couvre, **sans exécuter aucun plugin réel** (STT/TTS/permission remplacés par
/// des fakes purs injectés via `ProviderScope`), les exigences :
/// - R1.2 : Bouton_Micro avec Cible_Tactile ≥ 96×96 dp ;
/// - R1.3 : au plus 1 action principale + 3 actions secondaires ;
/// - R1.5 : libellé d'invite « Parler pour vendre » ;
/// - R1.6 : `ListeningIndicator` + texte partiel affichés pendant l'écoute ;
/// - R1.4 : capture démarrée **synchroniquement** au tap (startCapture) ;
/// - R2.4 : aucune UI réseau bloquante (pas de « connexion requise »).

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

/// Faux contrôleur : capture les appels à [startCapture] de façon **synchrone**
/// et permet de forcer un [VoiceFirstState] arbitraire pour piloter le rendu de
/// l'écran (phase d'écoute, texte partiel…). Aucune logique réelle n'est
/// exécutée : l'objectif est de vérifier le **câblage** de l'UI.
class _FakeVoiceFirstController extends VoiceFirstController {
  _FakeVoiceFirstController({VoiceFirstState? initialState})
      : super(
          stt: _NoopStt(),
          tts: _NoopTts(),
          permissionService: _NoopPermission(),
        ) {
    if (initialState != null) state = initialState;
  }

  int startCaptureCalls = 0;

  @override
  Future<void> startCapture() async {
    // Enregistrement synchrone : l'incrément a lieu dans le même cycle
    // d'évènement que le tap, sans aucun `await` préalable (R1.4).
    startCaptureCalls++;
  }
}

/// Construit l'écran sous test avec le contrôleur [controller] injecté et les
/// rappels d'actions secondaires optionnels.
Future<void> _pumpHome(
  WidgetTester tester, {
  required _FakeVoiceFirstController controller,
  VoidCallback? onOpenCatalogue,
  VoidCallback? onOpenHistory,
  VoidCallback? onOpenSettings,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        voiceFirstControllerProvider.overrideWith((ref) => controller),
      ],
      child: MaterialApp(
        theme: VoiceFirstTheme.light,
        home: VoiceFirstHomeScreen(
          onOpenCatalogue: onOpenCatalogue,
          onOpenHistory: onOpenHistory,
          onOpenSettings: onOpenSettings,
        ),
      ),
    ),
  );
  // `pump` (et non `pumpAndSettle`) : le ListeningIndicator anime en boucle.
  await tester.pump();
}

void main() {
  group('VoiceFirstHomeScreen — composition & dimensions', () {
    testWidgets(
      'Bouton_Micro expose une Cible_Tactile ≥ 96×96 dp (R1.2)',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(tester, controller: controller);

        final micFinder = find.byKey(const Key('mic_button'));
        expect(micFinder, findsOneWidget);

        final size = tester.getSize(micFinder);
        expect(
          size.width,
          greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp),
          reason: 'largeur du Bouton_Micro < 96 dp',
        );
        expect(
          size.height,
          greaterThanOrEqualTo(VoiceFirstDimensions.micButtonDp),
          reason: 'hauteur du Bouton_Micro < 96 dp',
        );
      },
    );

    testWidgets(
      'au plus 1 action principale + 3 actions secondaires (R1.3)',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(
          tester,
          controller: controller,
          onOpenCatalogue: () {},
          onOpenHistory: () {},
          onOpenSettings: () {},
        );

        // Une seule action principale (le Bouton_Micro).
        expect(find.byKey(const Key('mic_button')), findsOneWidget);

        // Les trois actions secondaires fournies sont rendues, et pas plus.
        final secondaryKeys = <Key>[
          const Key('secondary_catalogue'),
          const Key('secondary_history'),
          const Key('secondary_settings'),
        ];
        var secondaryCount = 0;
        for (final key in secondaryKeys) {
          if (find.byKey(key).evaluate().isNotEmpty) secondaryCount++;
        }
        expect(secondaryCount, 3);
        expect(secondaryCount, lessThanOrEqualTo(3));
      },
    );

    testWidgets(
      'affiche le libellé d’invite « Parler pour vendre » (R1.5)',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(tester, controller: controller);

        final labelFinder = find.byKey(const Key('mic_prompt_label'));
        expect(labelFinder, findsOneWidget);
        expect(
          tester.widget<Text>(labelFinder).data,
          VoiceFirstHomeScreen.micPromptLabel,
        );
        expect(find.text('Parler pour vendre'), findsOneWidget);
      },
    );

    testWidgets(
      'aucune UI réseau bloquante : pas de « connexion requise » (R2.4)',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(
          tester,
          controller: controller,
          onOpenCatalogue: () {},
          onOpenHistory: () {},
          onOpenSettings: () {},
        );

        expect(find.textContaining('connexion'), findsNothing);
        expect(find.textContaining('Connexion'), findsNothing);
        expect(find.byType(CircularProgressIndicator), findsNothing);
      },
    );
  });

  group('VoiceFirstHomeScreen — capture synchrone au tap (R1.4)', () {
    testWidgets(
      'le tap sur le Bouton_Micro appelle startCapture dans le même frame',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(tester, controller: controller);

        expect(controller.startCaptureCalls, 0);

        // Le geste de tap déclenche le callback `onTap` de façon synchrone ;
        // aucune frame supplémentaire n'est pompée avant l'assertion, ce qui
        // prouve que la capture démarre immédiatement (sans `await` préalable).
        await tester.tap(find.byKey(const Key('mic_button')));

        expect(controller.startCaptureCalls, 1);
      },
    );
  });

  group('VoiceFirstHomeScreen — indicateur d’écoute (R1.6, R3.1)', () {
    testWidgets(
      'phase ecoute → ListeningIndicator + texte partiel affichés, '
      'Bouton_Micro masqué',
      (tester) async {
        final controller = _FakeVoiceFirstController(
          initialState: const VoiceFirstState(
            phase: CapturePhase.ecoute,
            partialTranscript: 'trois robes',
          ),
        );

        await _pumpHome(tester, controller: controller);

        // Indicateur d'écoute présent (R1.6).
        expect(find.byKey(const Key('listening_indicator')), findsOneWidget);
        expect(find.byType(ListeningIndicator), findsOneWidget);

        // Transcription partielle reflétée en temps réel (R3.1).
        final partialFinder = find.byKey(const Key('partial_transcript'));
        expect(partialFinder, findsOneWidget);
        expect(
          tester.widget<Text>(partialFinder).data,
          contains('trois robes'),
        );

        // Le Bouton_Micro géant est remplacé par l'indicateur pendant l'écoute.
        expect(find.byKey(const Key('mic_button')), findsNothing);
      },
    );

    testWidgets(
      'phase repos → ListeningIndicator absent, Bouton_Micro présent',
      (tester) async {
        final controller = _FakeVoiceFirstController();

        await _pumpHome(tester, controller: controller);

        expect(find.byKey(const Key('listening_indicator')), findsNothing);
        expect(find.byKey(const Key('mic_button')), findsOneWidget);
      },
    );
  });
}
