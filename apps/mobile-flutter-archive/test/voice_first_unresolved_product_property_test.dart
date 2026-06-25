import 'dart:async';

import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_controller.dart';
import 'package:opaysbiz/features/voice_sale/application/voice_first_state.dart';
import 'package:opaysbiz/features/voice_sale/data/mic_permission_service.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 11.
///
/// **Property 11 : Produit non résolu non bloquant.**
/// Pour tout Brouillon_Vente dont le produit n'est pas résolu
/// (`productResolved == false`), la Popup_Confirmation s'affiche et marque le
/// produit comme « non résolu » sans interrompre le flux.
///
/// **Validates: Requirements 10.2**
///
/// Cible sous test : [VoiceFirstController] piloté via `onFinalTranscript`,
/// avec le résolveur produit **par défaut** (`UnresolvedProductResolver`) qui
/// ne résout jamais aucun produit. Les effets de bord sont injectés via des
/// fakes purs (permission accordée, STT disponible, TTS no-op) — aucun réseau,
/// aucune persistance. Bibliothèque PBT : `glados` (≥ 100 itérations via
/// `ExploreConfig`).
///
/// Générateur intelligent : on émet une phrase de vente française **bien
/// formée** que le `SaleDraftBuilder` accepte (cohérente avec ses règles
/// d'analyse) — « {quantité} {produit} à {prix} {devise} ». Le marqueur de prix
/// « à » rattache le second nombre au prix unitaire (le premier devient la
/// quantité), et le mot de devise porte les décimales attendues. Le nom de
/// produit provient d'un vocabulaire de mots simples qui survivent à l'analyse
/// (ni nombre, ni mot-outil, ni mot-devise). Avec le résolveur par défaut, le
/// produit reste donc systématiquement « non résolu ».

/// Mot de devise dicté + devise attendue correspondante.
class _CurrencyWord {
  const _CurrencyWord(this.word, this.currency);
  final String word;
  final Currency currency;
}

/// Vocabulaire de noms de produits sûrs : mots simples en minuscules,
/// non reconnus comme nombres, mots-outils ou devises par le constructeur.
const List<String> _productVocabulary = [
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
  'montres',
  'lampes',
];

/// Devises dictées couvrant les deux échelles (0 et 2 décimales).
const List<_CurrencyWord> _currencyWords = [
  _CurrencyWord('francs', Currency.cdf),
  _CurrencyWord('fc', Currency.cdf),
  _CurrencyWord('dollars', Currency.usd),
  _CurrencyWord('nairas', Currency.ngn),
  _CurrencyWord('cedis', Currency.ghs),
  _CurrencyWord('fcfa', Currency.xof),
  _CurrencyWord('cfa', Currency.xof),
  _CurrencyWord('xaf', Currency.xaf),
];

/// Cas de vente bien formé généré.
class _SaleCase {
  const _SaleCase({
    required this.quantity,
    required this.productName,
    required this.unitPriceMajor,
    required this.currencyWord,
  });

  final int quantity;
  final String productName;
  final int unitPriceMajor;
  final _CurrencyWord currencyWord;

  /// Phrase française bien formée acceptée par le constructeur.
  String get phrase =>
      '$quantity $productName à $unitPriceMajor ${currencyWord.word}';

  @override
  String toString() => '"$phrase"';
}

extension _SaleCaseAny on Any {
  Generator<int> get quantity => any.int.map((s) => 1 + (s.abs() % 999));

  Generator<int> get unitPriceMajor =>
      any.int.map((s) => 1 + (s.abs() % 1000000));

  Generator<String> get productName => choose(_productVocabulary);

  Generator<_CurrencyWord> get currencyWord => choose(_currencyWords);

  Generator<_SaleCase> get saleCase => quantity.bind(
        (q) => productName.bind(
          (name) => unitPriceMajor.bind(
            (price) => currencyWord.map(
              (cur) => _SaleCase(
                quantity: q,
                productName: name,
                unitPriceMajor: price,
                currencyWord: cur,
              ),
            ),
          ),
        ),
      );
}

/// Faux STT : disponible, sans matériel ni réseau. La session `listen` n'est pas
/// utilisée ici (on pilote directement `onFinalTranscript`).
class _FakeAvailableStt implements SttProvider {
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

/// Faux TTS no-op : disponible, n'énonce rien, n'échoue jamais.
class _NoopTts implements TtsProvider {
  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// Faux service de permission : micro toujours accordé.
class _GrantedPermission implements MicPermissionService {
  @override
  Future<MicPermissionStatus> ensureGranted() async =>
      MicPermissionStatus.granted;

  @override
  Future<void> openSettings() async {}
}

void main() {
  Glados<_SaleCase>(
    any.saleCase,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 11 — '
    'un produit non résolu mène à la confirmation sans bloquer le flux '
    '(Validates: Requirements 10.2)',
    (saleCase) async {
      // Contrôleur câblé avec des fakes purs et le résolveur produit PAR DÉFAUT
      // (UnresolvedProductResolver) : aucun produit n'est jamais résolu.
      final controller = VoiceFirstController(
        stt: _FakeAvailableStt(),
        tts: _NoopTts(),
        permissionService: _GrantedPermission(),
      );
      addTearDown(controller.dispose);

      // Dictée finalisée : construit le Brouillon_Vente et ouvre la confirmation.
      await controller.onFinalTranscript(saleCase.phrase);

      final state = controller.state;

      // 1) La phase de confirmation est atteinte (le flux n'est pas interrompu).
      expect(
        state.phase,
        CapturePhase.confirmation,
        reason: 'le récapitulatif doit s’afficher même produit non résolu',
      );

      // 2) Un brouillon est bien présent (récapitulatif affichable).
      expect(state.draft, isNotNull, reason: 'un brouillon doit être présent');
      final draft = state.draft!;

      // 3) Le produit est marqué « non résolu » par le résolveur par défaut.
      expect(
        draft.productResolved,
        isFalse,
        reason: 'le résolveur par défaut ne résout jamais de produit (R10.2)',
      );

      // 4) Le nom prononcé est conservé pour affichage (non bloquant) : le champ
      //    produit reste renseigné avec le nom dicté tel quel.
      expect(draft.productName.isPresent, isTrue);
      expect(draft.productName.valueOrNull, saleCase.productName);

      // 5) Aucun message bloquant / d'erreur n'empêche l'affichage : pas de
      //    message utilisateur, et la reconnaissance reste disponible.
      expect(
        state.userMessage,
        isNull,
        reason: 'aucun message ne doit interrompre l’affichage du récapitulatif',
      );
      expect(state.sttUnavailable, isFalse);
    },
  );
}
