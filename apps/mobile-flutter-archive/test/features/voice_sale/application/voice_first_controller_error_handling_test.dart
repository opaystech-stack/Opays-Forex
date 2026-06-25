import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Tests unitaires (exemples) — gestion d'erreurs du [VoiceFirstController].
///
/// Couvre la table « Error Handling » du design (`mobile-voice-first-ui`) côté
/// orchestrateur, via des **fakes purs** (aucun réseau, aucune persistance,
/// aucun matériel) injectés dans le contrôleur — aucune modification du code de
/// production.
///
/// Cas couverts :
/// - Permission micro refusée → message FR + accès réglages (R2.2) ;
/// - Reconnaissance vocale indisponible (R2.5) ;
/// - Transcription finalisée vide/blanche → retour accueil (R3.6) ;
/// - Synthèse vocale indisponible, non bloquante (R5.5) ;
/// - Transcription sans intent pendant la popup → état inchangé + aide FR
///   (R6.5, volet contrôleur de la Property 2).

// --- Fakes configurables -----------------------------------------------------

/// Faux service de permission : renvoie le [MicPermissionStatus] configuré et
/// compte les ouvertures de réglages.
class _FakePermissionService implements MicPermissionService {
  _FakePermissionService(this.status);

  final MicPermissionStatus status;
  int openSettingsCalls = 0;

  @override
  Future<MicPermissionStatus> ensureGranted() async => status;

  @override
  Future<void> openSettings() async => openSettingsCalls++;
}

/// Faux STT : disponibilité configurable. La session `listen` n'émet rien (les
/// transcriptions sont pilotées explicitement via les méthodes du contrôleur).
class _FakeStt implements SttProvider {
  _FakeStt({this.available = true});

  final bool available;
  int listenCalls = 0;

  @override
  Future<bool> isAvailable() async => available;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) {
    listenCalls++;
    return const Stream<TranscriptEvent>.empty();
  }

  @override
  Future<void> stop() async {}
}

/// Faux TTS : disponibilité configurable, énoncé no-op, ne lève jamais.
class _FakeTts implements TtsProvider {
  _FakeTts({this.available = true});

  final bool available;
  int speakCalls = 0;

  @override
  Future<bool> isAvailable() async => available;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async =>
      speakCalls++;

  @override
  Future<void> stop() async {}
}

VoiceFirstController _buildController({
  MicPermissionStatus permission = MicPermissionStatus.granted,
  bool sttAvailable = true,
  bool ttsAvailable = true,
  _FakePermissionService? permissionService,
  _FakeStt? stt,
  _FakeTts? tts,
}) {
  return VoiceFirstController(
    stt: stt ?? _FakeStt(available: sttAvailable),
    tts: tts ?? _FakeTts(available: ttsAvailable),
    permissionService: permissionService ?? _FakePermissionService(permission),
  );
}

void main() {
  group('VoiceFirstController — gestion d’erreurs', () {
    test(
      'permission refusée → message FR de permission, pas de capture (R2.2)',
      () async {
        final perm = _FakePermissionService(MicPermissionStatus.denied);
        final stt = _FakeStt();
        final controller = _buildController(permissionService: perm, stt: stt);
        addTearDown(controller.dispose);

        await controller.startCapture();

        expect(
          controller.state.userMessage,
          VoiceFirstController.permissionMessage,
        );
        expect(controller.state.phase, CapturePhase.repos);
        expect(controller.state.draft, isNull);
        // Aucune capture n'a démarré : le STT n'est jamais écouté.
        expect(stt.listenCalls, 0);
      },
    );

    test(
      'permission refusée définitivement → même message FR, pas de capture (R2.2)',
      () async {
        final perm =
            _FakePermissionService(MicPermissionStatus.permanentlyDenied);
        final stt = _FakeStt();
        final controller = _buildController(permissionService: perm, stt: stt);
        addTearDown(controller.dispose);

        await controller.startCapture();

        expect(
          controller.state.userMessage,
          VoiceFirstController.permissionMessage,
        );
        expect(controller.state.phase, CapturePhase.repos);
        expect(stt.listenCalls, 0);
      },
    );

    test(
      'openMicSettings délègue au service de permission (accès réglages, R2.2)',
      () async {
        final perm = _FakePermissionService(MicPermissionStatus.denied);
        final controller = _buildController(permissionService: perm);
        addTearDown(controller.dispose);

        await controller.openMicSettings();

        expect(perm.openSettingsCalls, 1);
      },
    );

    test(
      'reconnaissance vocale indisponible → phase indisponible + message FR, '
      'autres fonctions conservées (R2.5)',
      () async {
        final stt = _FakeStt(available: false);
        final controller = _buildController(stt: stt);
        addTearDown(controller.dispose);

        await controller.startCapture();

        expect(controller.state.sttUnavailable, isTrue);
        expect(controller.state.phase, CapturePhase.indisponible);
        expect(
          controller.state.userMessage,
          VoiceFirstController.sttUnavailableMessage,
        );
        // Indisponibilité signalée sans tentative d'écoute bloquante.
        expect(stt.listenCalls, 0);
        // Aucun message « connexion requise » : message purement local (R2.4).
        expect(
          controller.state.userMessage,
          isNot(contains('connexion')),
        );
      },
    );

    test(
      'transcription finalisée vide/blanche → retour accueil + message FR (R3.6)',
      () async {
        final controller = _buildController();
        addTearDown(controller.dispose);

        await controller.onFinalTranscript('   ');

        expect(controller.state.draft, isNull);
        expect(controller.state.phase, CapturePhase.repos);
        expect(
          controller.state.userMessage,
          VoiceFirstController.emptyTranscriptMessage,
        );
        expect(controller.state.partialTranscript, isEmpty);
      },
    );

    test(
      'synthèse vocale indisponible → popup affichée sans relecture, non '
      'bloquant (R5.5)',
      () async {
        final tts = _FakeTts(available: false);
        final controller = _buildController(tts: tts);
        addTearDown(controller.dispose);

        // Dictée bien formée : un Brouillon_Vente est construit et la
        // confirmation s'ouvre, même si la synthèse vocale est indisponible.
        await controller.onFinalTranscript('3 robes à 5000 francs');

        // Le récapitulatif reste affiché (le brouillon est présent).
        expect(controller.state.draft, isNotNull);
        expect(controller.state.phase, CapturePhase.confirmation);
        // Indisponibilité TTS signalée, sans erreur bloquante ni énoncé.
        expect(controller.state.ttsUnavailable, isTrue);
        expect(tts.speakCalls, 0);
        // Aucun message d'erreur bloquant.
        expect(controller.state.userMessage, isNull);
      },
    );

    test(
      'transcription sans intent dans la popup → état (brouillon + phase) '
      'inchangé + aide FR (R6.5)',
      () async {
        final controller = _buildController();
        addTearDown(controller.dispose);

        // Affiche d'abord un Brouillon_Vente (popup de confirmation ouverte).
        await controller.onFinalTranscript('3 robes à 5000 francs');
        final draftBefore = controller.state.draft;
        final phaseBefore = controller.state.phase;
        expect(draftBefore, isNotNull);
        expect(phaseBefore, CapturePhase.confirmation);

        // Transcription ne correspondant à aucun Intent_Vocal.
        controller.onConfirmationTranscript('bla bla');

        // État strictement inchangé hormis le message d'aide.
        expect(controller.state.draft, draftBefore);
        expect(controller.state.phase, phaseBefore);
        expect(
          controller.state.userMessage,
          VoiceFirstController.voiceCommandsHelpMessage,
        );
      },
    );
  });
}
