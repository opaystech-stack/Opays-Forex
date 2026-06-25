import 'dart:async';

import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 4.
///
/// **Property 4 : Invariant de sûreté — aucune validation ni persistance sans
/// confirmation explicite.**
/// Pour toute séquence d'évènements ne contenant aucune confirmation explicite
/// (ni appui sur Confirmer, ni intent « confirmer »), le Brouillon_Vente n'est
/// jamais marqué validé et aucune opération de persistance/validation n'est
/// invoquée.
///
/// **Validates: Requirements 3.7, 6.6**
///
/// Cible sous test : [VoiceFirstController] (couche application). Bibliothèque
/// PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// Chaque cas tire une **graine** entière dont on dérive un `Random`
/// déterministe, puis on génère une séquence aléatoire d'évènements pris
/// **exclusivement** dans l'ensemble suivant — qui **exclut volontairement**
/// toute confirmation explicite :
///   - `startCapture()` ;
///   - `onPartialTranscript(x)` (texte partiel arbitraire) ;
///   - `onFinalTranscript(saleText)` (dictée de vente bien formée → construit
///     un Brouillon_Vente et ouvre la confirmation) ;
///   - `cancel()` ;
///   - `correct()` ;
///   - `onConfirmationTranscript(p)` où `p` est une phrase **non-confirmer**
///     (synonyme d'annuler/corriger, ou bruit reconnu `aucun`).
///
/// `confirm()` n'est **jamais** appelé et aucun synonyme de « confirmer » n'est
/// jamais injecté : le seul point de validation/persistance du contrôleur — le
/// rappel optionnel `onSaleConfirmed` (point d'extension R10) — ne doit donc
/// jamais être invoqué. On injecte un **espion** sur ce rappel et on vérifie
/// qu'il n'est **jamais** appelé.

/// Faux service de permission micro : accorde toujours l'accès (granted), sans
/// matériel ni système. Permet à la capture de démarrer dans le flux de test.
class _GrantingPermissionService implements MicPermissionService {
  const _GrantingPermissionService();

  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Faux SttProvider : disponible (`isAvailable` = true) et dont `listen`
/// retourne un flux **contrôlable** mais qui n'émet aucun évènement de lui-même
/// (les transcriptions sont pilotées explicitement via les méthodes du
/// contrôleur dans la séquence générée). Aucun matériel ni réseau.
class _FakeStt implements SttProvider {
  final List<StreamController<TranscriptEvent>> _controllers = [];

  @override
  Future<bool> isAvailable() async => true;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) {
    final controller = StreamController<TranscriptEvent>();
    _controllers.add(controller);
    return controller.stream;
  }

  @override
  Future<void> stop() async {
    for (final c in _controllers) {
      if (!c.isClosed) {
        await c.close();
      }
    }
  }
}

/// Faux TtsProvider : disponible et silencieux (no-op). Ne déclenche aucun
/// effet de bord ni validation.
class _FakeTts implements TtsProvider {
  const _FakeTts();

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Évènements générables — **sans** confirmation explicite.
enum _Event {
  startCapture,
  onPartial,
  onFinal,
  cancel,
  correct,
  onConfirmationNonConfirmer,
}

/// Textes partiels arbitraires (sans valeur de commande).
const List<String> _partialTexts = <String>[
  '',
  'deux',
  'trois robes',
  'cinq',
  'tissu',
  'euh',
];

/// Dictées de vente **bien formées** : construisent un Brouillon_Vente complet
/// (quantité, produit, prix unitaire) afin que la confirmation s'ouvre — sans
/// jamais être confirmée dans la séquence.
const List<String> _saleTexts = <String>[
  '3 robes à 5000 francs',
  'deux tissu wax à 2500 francs',
  'cinq perles pour 1000 francs',
  '4 sacs à 7500 fc',
];

/// Phrases **non-confirmer** injectées dans la popup : synonymes d'annuler /
/// corriger, ou bruit neutre reconnu `aucun`. Aucune n'est un synonyme de
/// « confirmer » → ne peut jamais déclencher de validation.
const List<String> _nonConfirmerPhrases = <String>[
  'annuler',
  'non',
  'stop',
  'arrete',
  'corriger',
  'corrige',
  'change',
  'recommence',
  'bla bla',
  'rien du tout',
  'patron',
  'euh je sais pas',
];

T _pick<T>(List<T> items, Random r) => items[r.nextInt(items.length)];

class _Scenario {
  const _Scenario(this.seed);
  final int seed;
}

Generator<_Scenario> _scenario() => any.int.map(_Scenario.new);

void main() {
  group('Feature: mobile-voice-first-ui, Property 4', () {
    Glados<_Scenario>(
      _scenario(),
      ExploreConfig(numRuns: 200),
    ).test(
      'aucune séquence sans confirmation explicite ne valide/persiste la vente '
      '(le rappel onSaleConfirmed n’est jamais invoqué) '
      '(Validates: Requirements 3.7, 6.6)',
      (_Scenario scenario) async {
        final r = Random(scenario.seed);

        // Espion sur le SEUL point de validation/persistance du contrôleur.
        final confirmed = <SaleDraft>[];

        final stt = _FakeStt();
        final controller = VoiceFirstController(
          stt: stt,
          tts: const _FakeTts(),
          permissionService: const _GrantingPermissionService(),
          onSaleConfirmed: confirmed.add,
        );

        try {
          // Séquence de 1 à 12 évènements, sans aucune confirmation explicite.
          final length = 1 + r.nextInt(12);
          const events = _Event.values;
          for (var i = 0; i < length; i++) {
            final event = _pick(events, r);
            switch (event) {
              case _Event.startCapture:
                await controller.startCapture();
              case _Event.onPartial:
                controller.onPartialTranscript(_pick(_partialTexts, r));
              case _Event.onFinal:
                await controller.onFinalTranscript(_pick(_saleTexts, r));
              case _Event.cancel:
                controller.cancel();
              case _Event.correct:
                await controller.correct();
              case _Event.onConfirmationNonConfirmer:
                controller.onConfirmationTranscript(
                  _pick(_nonConfirmerPhrases, r),
                );
            }
          }

          // Laisse retomber tout travail asynchrone « fire-and-forget »
          // (p. ex. `unawaited(correct())` déclenché par un intent « corriger »)
          // avant l'assertion et la libération du contrôleur.
          for (var k = 0; k < 10; k++) {
            await Future<void>.delayed(Duration.zero);
          }

          // Invariant de sûreté : sans confirmation explicite, la vente n'est
          // jamais validée ni persistée (R3.7, R6.6).
          expect(
            confirmed,
            isEmpty,
            reason: 'onSaleConfirmed ne doit jamais être invoqué sans '
                'confirmation explicite (graine ${scenario.seed})',
          );
        } finally {
          controller.dispose();
          await stt.stop();
        }
      },
    );
  });
}
