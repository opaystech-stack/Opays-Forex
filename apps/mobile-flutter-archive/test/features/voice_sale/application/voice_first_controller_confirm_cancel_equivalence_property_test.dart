import 'dart:async';

import 'package:glados/glados.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';
import 'package:opaysbiz/features/voice_sale/domain/voice_intent.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 3.
///
/// **Property 3 : Équivalence confirmation/annulation vocale et tactile.**
/// Pour tout état affichant un Brouillon_Vente, le traitement de l'intent
/// « confirmer » produit exactement le même état résultant que l'appui sur le
/// bouton Confirmer, et l'intent « annuler » produit exactement le même état
/// résultant que l'appui sur le bouton Annuler.
///
/// **Validates: Requirements 6.2, 6.3**
///
/// Cible sous test : [VoiceFirstController] (couche `application`). Bibliothèque
/// PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// Chaque cas tire une **phrase de vente bien formée**
/// (« {quantité} {produit} à {prix} {devise} ») que le `SaleDraftBuilder` (via
/// le contrôleur) transforme en Brouillon_Vente, plus une **graine** servant à
/// choisir un synonyme valide de « confirmer » et d'« annuler » dans les listes
/// **publiques** d'[IntentRecognizer]. Deux instances de contrôleur **identiques**
/// (fakes : permission accordée, STT disponible, TTS no-op) sont amenées à la
/// **phase de confirmation** avec le **même** brouillon, puis on applique
/// l'action **tactile** à l'une et l'**équivalent vocal** à l'autre. L'état
/// résultant ([VoiceFirstState], égalité de valeur Freezed) doit être identique,
/// de même que le canal latéral `onSaleConfirmed` (compté identiquement).

/// Vocabulaire de noms de produits sûrs (ni nombre, ni mot-outil, ni devise).
const List<String> _productVocabulary = <String>[
  'robes',
  'perles',
  'colliers',
  'bracelets',
  'pagnes',
  'chemises',
  'sacs',
  'foulards',
  'boubous',
  'ceintures',
];

/// Mots de devise dictés (couvrent 0 et 2 décimales).
const List<String> _currencyWords = <String>[
  'francs',
  'fc',
  'dollars',
  'nairas',
  'cedis',
  'fcfa',
  'cfa',
  'xaf',
];

/// Cas généré : une vente bien formée + une graine de sélection de synonymes.
class _EquivCase {
  const _EquivCase({
    required this.quantity,
    required this.product,
    required this.priceMajor,
    required this.currencyWord,
    required this.seed,
  });

  final int quantity;
  final String product;
  final int priceMajor;
  final String currencyWord;
  final int seed;

  /// Phrase française bien formée acceptée par le constructeur de brouillon.
  String get phrase => '$quantity $product à $priceMajor $currencyWord';

  @override
  String toString() => '"$phrase" (seed: $seed)';
}

extension _EquivCaseAny on Any {
  Generator<int> get quantity => any.int.map((s) => 1 + (s.abs() % 999));

  Generator<int> get priceMajor => any.int.map((s) => 1 + (s.abs() % 1000000));

  Generator<_EquivCase> get equivCase => quantity.bind(
        (q) => choose(_productVocabulary).bind(
          (product) => priceMajor.bind(
            (price) => choose(_currencyWords).bind(
              (cur) => any.int.map(
                (seed) => _EquivCase(
                  quantity: q,
                  product: product,
                  priceMajor: price,
                  currencyWord: cur,
                  seed: seed,
                ),
              ),
            ),
          ),
        ),
      );
}

/// Faux service de permission : toujours accordée (pas de matériel ni réseau).
class _GrantedPermission implements MicPermissionService {
  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

/// Faux STT : disponible, flux contrôlable (vide ici : on injecte la
/// transcription finale directement via `onFinalTranscript`).
class _FakeStt implements SttProvider {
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

/// Faux TTS : disponible, énoncé no-op (aucune relecture réelle).
class _NoopTts implements TtsProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Construit un contrôleur isolé + la liste-espion de son canal `onSaleConfirmed`.
({VoiceFirstController controller, List<SaleDraft> confirmed}) _build() {
  final confirmed = <SaleDraft>[];
  final controller = VoiceFirstController(
    stt: _FakeStt(),
    tts: _NoopTts(),
    permissionService: _GrantedPermission(),
    onSaleConfirmed: confirmed.add,
  );
  return (controller: controller, confirmed: confirmed);
}

void main() {
  group('Feature: mobile-voice-first-ui, Property 3', () {
    Glados<_EquivCase>(
      any.equivCase,
      ExploreConfig(numRuns: 200),
    ).test(
      'confirmer/annuler vocal ≡ Confirmer/Annuler tactile '
      '(Validates: Requirements 6.2, 6.3)',
      (_EquivCase c) async {
        final r = Random(c.seed);
        final confirmerSynonym = IntentRecognizer
            .confirmerSynonyms[r.nextInt(IntentRecognizer.confirmerSynonyms.length)];
        final annulerSynonym = IntentRecognizer
            .annulerSynonyms[r.nextInt(IntentRecognizer.annulerSynonyms.length)];

        // --- Équivalence CONFIRMER : tactile confirm() ≡ vocal "confirmer" ---
        final tactileConfirm = _build();
        final vocalConfirm = _build();
        await tactileConfirm.controller.onFinalTranscript(c.phrase);
        await vocalConfirm.controller.onFinalTranscript(c.phrase);

        // Pré-condition : les deux contrôleurs affichent le MÊME brouillon.
        expect(
          tactileConfirm.controller.state.phase,
          CapturePhase.confirmation,
          reason: 'phrase « ${c.phrase} » doit amener à la confirmation',
        );
        expect(
          vocalConfirm.controller.state,
          equals(tactileConfirm.controller.state),
          reason: 'états initiaux identiques avant action',
        );

        tactileConfirm.controller.confirm();
        vocalConfirm.controller.onConfirmationTranscript(confirmerSynonym);

        expect(
          vocalConfirm.controller.state,
          equals(tactileConfirm.controller.state),
          reason: 'intent « confirmer » (« $confirmerSynonym ») doit produire '
              "exactement le même état que l'appui sur Confirmer (R6.2)",
        );
        // Canal latéral `onSaleConfirmed` compté identiquement.
        expect(
          vocalConfirm.confirmed,
          equals(tactileConfirm.confirmed),
          reason: 'la validation explicite (tactile ou vocale) invoque le '
              'rappel avec le même Brouillon_Vente',
        );

        // --- Équivalence ANNULER : tactile cancel() ≡ vocal "annuler" --------
        final tactileCancel = _build();
        final vocalCancel = _build();
        await tactileCancel.controller.onFinalTranscript(c.phrase);
        await vocalCancel.controller.onFinalTranscript(c.phrase);

        expect(
          vocalCancel.controller.state,
          equals(tactileCancel.controller.state),
          reason: 'états initiaux identiques avant action',
        );

        tactileCancel.controller.cancel();
        vocalCancel.controller.onConfirmationTranscript(annulerSynonym);

        expect(
          vocalCancel.controller.state,
          equals(tactileCancel.controller.state),
          reason: 'intent « annuler » (« $annulerSynonym ») doit produire '
              "exactement le même état que l'appui sur Annuler (R6.3)",
        );
        // L'annulation ne valide jamais : aucun appel au canal latéral.
        expect(tactileCancel.confirmed, isEmpty);
        expect(
          vocalCancel.confirmed,
          equals(tactileCancel.confirmed),
          reason: 'annuler ne déclenche aucune validation (canal latéral vide)',
        );

        tactileConfirm.controller.dispose();
        vocalConfirm.controller.dispose();
        tactileCancel.controller.dispose();
        vocalCancel.controller.dispose();
      },
    );
  });
}
