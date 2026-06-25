import 'dart:async';

import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 7.
///
/// **Property 7 : Application de la langue de reconnaissance sélectionnée.**
/// *Pour toute* langue de reconnaissance sélectionnée, la session de capture en
/// cours est démarrée avec exactement cette langue (round-trip de configuration ;
/// défaut = `fr-FR`).
///
/// **Validates: Requirements 3.4, 3.5**
///
/// Cible sous test : [VoiceFirstController.setRecognitionLocale] +
/// [VoiceFirstController.startCapture] (couche `application`). On vérifie le
/// **round-trip de configuration** : la langue sélectionnée est exactement celle
/// passée à [SttProvider.listen] lors du démarrage de la session. Bibliothèque
/// PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
///
/// On construit des cas couvrant l'espace d'entrée pertinent :
///  * une **langue valide** tirée d'un vocabulaire de locales BCP-47 plausibles
///    (fr-FR, en-US, langues locales RDC…), exerçant R3.5 ;
///  * la **même langue entourée d'espaces**, exerçant la normalisation `trim()` ;
///  * une **sélection vide/blanche** (chaîne vide ou espaces seuls), qui doit
///    retomber sur le défaut `fr-FR` (R3.4) d'après la normalisation du
///    contrôleur.
///
/// Chaque cas porte la valeur `input` passée à `setRecognitionLocale` et la
/// valeur `expected` que la session de capture doit réellement utiliser.

/// Faux [SttProvider] **enregistreur** : capture le `localeId` passé à [listen]
/// (cœur du round-trip de la Property 7) et signale toujours la disponibilité.
class _RecordingSttProvider implements SttProvider {
  /// Dernière langue effectivement transmise à [listen] (`null` si jamais
  /// appelé).
  String? lastLocaleId;

  /// Nombre d'ouvertures de session (doit valoir 1 après un `startCapture`).
  int listenCalls = 0;

  @override
  Future<bool> isAvailable() async => true;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) {
    listenCalls++;
    lastLocaleId = localeId;
    // Flux qui ne se finalise pas : on garde la session « en écoute » afin
    // d'isoler la vérification de la langue de toute construction de brouillon.
    return StreamController<TranscriptEvent>().stream;
  }

  @override
  Future<void> stop() async {}
}

/// Faux [TtsProvider] silencieux : la relecture n'intervient pas dans ce flux
/// (aucun brouillon finalisé), mais l'interface doit être satisfaite.
class _SilentTtsProvider implements TtsProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Faux service de permission qui accorde toujours l'accès micro : la capture
/// peut démarrer sans branche d'erreur (préconditions de la Property 7).
class _GrantingMicPermissionService implements MicPermissionService {
  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Vocabulaire de locales BCP-47 plausibles (français par défaut, langues
/// locales RDC ciblées par le produit, et quelques langues internationales).
const List<String> _localeVocabulary = <String>[
  'fr-FR',
  'fr-CD',
  'en-US',
  'en-GB',
  'sw-CD',
  'sw-KE',
  'ln-CD',
  'pt-PT',
  'es-ES',
  'ar-SA',
];

/// Un cas de sélection de langue : ce qui est saisi vs. ce qui doit être appliqué.
class _LocaleCase {
  const _LocaleCase({required this.input, required this.expected});

  /// Valeur transmise à `setRecognitionLocale`.
  final String input;

  /// Langue attendue lors du démarrage de la session (après normalisation).
  final String expected;

  @override
  String toString() => '_LocaleCase(input: "$input", expected: "$expected")';
}

/// Construit le cas selon la décoration tirée :
///  * 0 → langue brute (R3.5) ;
///  * 1 → langue entourée d'espaces (normalisation `trim`) ;
///  * autre → sélection vide/blanche → défaut `fr-FR` (R3.4).
_LocaleCase _buildLocaleCase(String base, int deco, int pad) {
  switch (deco) {
    case 0:
      return _LocaleCase(input: base, expected: base);
    case 1:
      final spaces = ' ' * pad; // pad ∈ {1,2,3}
      return _LocaleCase(input: '$spaces$base$spaces', expected: base);
    default:
      final blank = ' ' * (pad - 1); // '' | ' ' | '  '
      return _LocaleCase(input: blank, expected: kDefaultSttLocaleId);
  }
}

extension _LocaleCaseAny on Any {
  Generator<String> get baseLocale => choose(_localeVocabulary);

  Generator<_LocaleCase> get localeCase => baseLocale.bind(
        (base) => any.intInRange(0, 3).bind(
          (deco) => any.intInRange(1, 4).map(
            (pad) => _buildLocaleCase(base, deco, pad),
          ),
        ),
      );
}

VoiceFirstController _makeController(_RecordingSttProvider stt) {
  return VoiceFirstController(
    stt: stt,
    tts: _SilentTtsProvider(),
    permissionService: _GrantingMicPermissionService(),
  );
}

void main() {
  group('Feature: mobile-voice-first-ui, Property 7', () {
    // -------------------------------------------------------------------------
    // Cœur de la Property 7 : round-trip de configuration. La langue
    // sélectionnée (après normalisation) est exactement celle utilisée pour
    // démarrer la session de capture (R3.4/R3.5).
    // -------------------------------------------------------------------------
    Glados<_LocaleCase>(
      any.localeCase,
      ExploreConfig(numRuns: 200),
    ).test(
      'la session de capture démarre avec la langue sélectionnée '
      '(Validates: Requirements 3.4, 3.5)',
      (lc) async {
        final stt = _RecordingSttProvider();
        final controller = _makeController(stt);
        addTearDown(controller.dispose);

        controller.setRecognitionLocale(lc.input);
        await controller.startCapture();

        // La session a bien été ouverte exactement une fois…
        expect(
          stt.listenCalls,
          1,
          reason: 'startCapture doit ouvrir une seule session pour $lc',
        );
        // …avec exactement la langue sélectionnée (normalisée).
        expect(
          stt.lastLocaleId,
          lc.expected,
          reason: 'la langue de la session doit être "${lc.expected}" pour $lc',
        );
      },
    );
  });

  // ---------------------------------------------------------------------------
  // Cas par défaut (R3.4) : sans aucune sélection, la langue de reconnaissance
  // appliquée à la session est `fr-FR`.
  // ---------------------------------------------------------------------------
  test(
    'Feature: mobile-voice-first-ui, Property 7 — défaut fr-FR sans sélection '
    '(Validates: Requirements 3.4)',
    () async {
      final stt = _RecordingSttProvider();
      final controller = _makeController(stt);
      addTearDown(controller.dispose);

      await controller.startCapture();

      expect(stt.lastLocaleId, kDefaultSttLocaleId);
      expect(stt.lastLocaleId, 'fr-FR');
    },
  );
}
