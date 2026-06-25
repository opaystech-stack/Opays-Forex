import 'dart:async';

import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 5.
///
/// **Property 5 : Reflet du texte partiel.**
/// *Pour toute* séquence de transcriptions partielles émise par le
/// [SttProvider] pendant une capture active, la **dernière** valeur partielle
/// émise est exactement celle exposée dans [VoiceFirstState.partialTranscript].
///
/// **Validates: Requirements 3.1**
///
/// Cible sous test : [VoiceFirstController] (couche `application`) — câblage
/// `SttProvider.listen()` → `onPartialTranscript` → `state.partialTranscript`.
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// On génère une **liste non vide** de fragments de transcription partielle
/// tirés d'un vocabulaire plausible de dictée de vente (quantité, produit,
/// prix s'accumulant au fil de l'élocution), incluant la chaîne vide pour
/// exercer le reflet d'un dernier partiel vide. Les événements sont **poussés
/// à travers le flux** réel du provider (et non en pilotant directement
/// `onPartialTranscript`) afin de valider le câblage de bout en bout. Aucun
/// événement **final** n'est émis : le flux reste en phase [CapturePhase.ecoute]
/// (« capture active »), précondition de la propriété.

/// Faux [SttProvider] **contrôlable** : `listen()` renvoie un flux dont le test
/// pilote les émissions via [emitPartial]. Disponible et 100 % sur l'appareil
/// (aucun matériel, aucun réseau).
///
/// Le [StreamController] est créé **paresseusement** dans [listen] (et non au
/// constructeur) car le contrôleur appelle [stop] juste avant de s'abonner :
/// créer le flux dans `listen` garantit qu'il est ouvert au moment de l'écoute.
class _ControllableSttProvider implements SttProvider {
  StreamController<TranscriptEvent>? _controller;

  /// Dernière langue transmise à [listen] (diagnostic).
  String? lastLocaleId;

  @override
  Future<bool> isAvailable() async => true;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) {
    lastLocaleId = localeId;
    final controller = StreamController<TranscriptEvent>();
    _controller = controller;
    return controller.stream;
  }

  /// Émet un événement **partiel** (jamais final) puis laisse l'« event loop »
  /// délivrer l'événement à l'abonné du contrôleur avant de rendre la main.
  Future<void> emitPartial(String text) async {
    final controller = _controller;
    if (controller != null && !controller.isClosed) {
      controller.add(TranscriptEvent.partial(text));
    }
    // Laisse le callback d'abonnement (`onPartialTranscript`) s'exécuter.
    await Future<void>.delayed(Duration.zero);
  }

  @override
  Future<void> stop() async {
    final controller = _controller;
    if (controller != null && !controller.isClosed) {
      await controller.close();
    }
  }
}

/// Faux [TtsProvider] silencieux (no-op) : la relecture n'intervient pas tant
/// qu'aucun brouillon n'est finalisé, mais l'interface doit être satisfaite.
class _SilentTtsProvider implements TtsProvider {
  const _SilentTtsProvider();

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Faux service de permission qui accorde toujours l'accès micro : la capture
/// démarre sans branche d'erreur (précondition « capture active »).
class _GrantingMicPermissionService implements MicPermissionService {
  const _GrantingMicPermissionService();

  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Fragments de transcription partielle plausibles pendant une dictée de vente.
/// La chaîne vide est incluse pour exercer le reflet d'un dernier partiel vide.
const List<String> _partialFragments = <String>[
  '',
  'trois',
  'trois robes',
  'trois robes à',
  'trois robes à 5000',
  'deux',
  'deux tissus wax',
  'cinq perles',
  'cinq perles à 1000',
  'quatre sacs',
  'quatre sacs à 7500 francs',
  'euh',
  'tissu',
  'un',
  'dix pagnes à 12000',
];

extension _PartialAny on Any {
  /// Un fragment de transcription partielle.
  Generator<String> get partialFragment => choose(_partialFragments);

  /// Une séquence **non vide** de fragments partiels.
  Generator<List<String>> get partialSequence => nonEmptyList(partialFragment);
}

VoiceFirstController _makeController(_ControllableSttProvider stt) {
  return VoiceFirstController(
    stt: stt,
    tts: const _SilentTtsProvider(),
    permissionService: const _GrantingMicPermissionService(),
  );
}

void main() {
  group('Feature: mobile-voice-first-ui, Property 5', () {
    // -------------------------------------------------------------------------
    // Cœur de la Property 5 : après avoir poussé une séquence de partiels à
    // travers le flux STT pendant une capture active, l'état expose exactement
    // le DERNIER partiel émis (R3.1).
    // -------------------------------------------------------------------------
    Glados<List<String>>(
      any.partialSequence,
      ExploreConfig(numRuns: 200),
    ).test(
      'partialTranscript reflète exactement le dernier partiel émis '
      '(Validates: Requirements 3.1)',
      (List<String> partials) async {
        final stt = _ControllableSttProvider();
        final controller = _makeController(stt);

        try {
          await controller.startCapture();

          // Précondition : la capture est active (phase d'écoute).
          expect(
            controller.state.phase,
            CapturePhase.ecoute,
            reason: 'la capture doit être active avant de pousser les partiels',
          );

          for (final partial in partials) {
            await stt.emitPartial(partial);
          }

          // Reflet exact du dernier partiel émis.
          expect(
            controller.state.partialTranscript,
            partials.last,
            reason: 'partialTranscript doit valoir le dernier partiel émis '
                'pour la séquence $partials',
          );

          // Aucun événement final émis : on reste en écoute (capture active).
          expect(
            controller.state.phase,
            CapturePhase.ecoute,
            reason: 'sans événement final, le flux doit rester en écoute',
          );
        } finally {
          controller.dispose();
        }
      },
    );
  });
}
