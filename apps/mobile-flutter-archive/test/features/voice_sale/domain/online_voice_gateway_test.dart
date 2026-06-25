import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/local_nlu_parser.dart';
import 'package:opaysbiz/features/voice_sale/domain/online_voice_gateway.dart';
import 'package:opaysbiz/features/voice_sale/domain/voice_intent.dart';

/// Processeur en ligne factice : permet de simuler succès, latence et erreur
/// sans réseau réel (aucun mock de framework).
class _FakeOnlineProcessor implements OnlineVoiceProcessor {
  _FakeOnlineProcessor({this.delay = Duration.zero, this.shouldThrow = false});

  final Duration delay;
  final bool shouldThrow;
  int calls = 0;

  @override
  Future<VoiceDraft> process(String transcript) async {
    calls++;
    if (delay > Duration.zero) {
      await Future<void>.delayed(delay);
    }
    if (shouldThrow) {
      throw StateError('réseau indisponible');
    }
    // Brouillon « en ligne » distinct : produit de catégorie loyer pour le
    // distinguer d'un repli local.
    final local = LocalNluParser();
    return local.parse('loyer en ligne $transcript');
  }
}

void main() {
  group('LocalNluParser', () {
    final parser = LocalNluParser();

    test('produit toujours un brouillon, même pour une transcription vide '
        '(garantie R18.6)', () {
      final draft = parser.parse('');
      expect(draft, isA<VoiceSaleDraft>());
    });

    test('classe une phrase de dépense en Brouillon_Depense', () {
      final draft = parser.parse("j'ai payé cinq dollars pour le transport");
      expect(draft, isA<VoiceExpenseDraft>());
      final expense = (draft as VoiceExpenseDraft).draft;
      expect(expense.amountMinor.valueOrNull, 500); // 5 USD -> 500 mineures
      expect(expense.currency, Currency.usd);
    });

    test('classe une phrase de vente en Brouillon_Vente', () {
      final draft = parser.parse('je vends 3 robes à 5000 francs');
      expect(draft, isA<VoiceSaleDraft>());
      final sale = (draft as VoiceSaleDraft).draft;
      expect(sale.quantity.valueOrNull, 3);
    });

    test('une vente avec un mot ambigu reste une vente (priorité vente)', () {
      // « stock » est un signal de dépense, mais « vends » prime.
      final draft = parser.parse('je vends du stock');
      expect(draft, isA<VoiceSaleDraft>());
    });

    test('reconnaît les commandes de contrôle via IntentRecognizer (R18.3)',
        () {
      expect(parser.recognizeIntent('oui confirmer'), VoiceIntent.confirmer);
      expect(parser.recognizeIntent('annuler'), VoiceIntent.annuler);
      expect(parser.recognizeIntent('bla bla'), VoiceIntent.aucun);
    });
  });

  group('OnlineVoiceGateway', () {
    test('hors réseau ⇒ Repli_Local immédiat (R18.1)', () async {
      final processor = _FakeOnlineProcessor();
      final gateway = OnlineVoiceGateway(
        localParser: LocalNluParser(),
        onlineProcessor: processor,
      );

      final result = await gateway.process('je vends 2 colliers', online: false);

      expect(result.source, VoiceProcessingSource.repliLocal);
      expect(result.isRepliLocal, isTrue);
      expect(processor.calls, 0, reason: 'aucun appel réseau hors ligne');
      expect(result.draft, isA<VoiceSaleDraft>());
    });

    test('en ligne et rapide ⇒ résultat en ligne (R18 nominal)', () async {
      final processor = _FakeOnlineProcessor(delay: const Duration(milliseconds: 10));
      final gateway = OnlineVoiceGateway(
        localParser: LocalNluParser(),
        onlineProcessor: processor,
      );

      final result = await gateway.process('transport', online: true);

      expect(result.source, VoiceProcessingSource.online);
      expect(processor.calls, 1);
    });

    test('dépassement du Seuil_Latence ⇒ Repli_Local (R18.2)', () async {
      // Le processeur répond après 3 s, au-delà du seuil de 2 s.
      final processor = _FakeOnlineProcessor(delay: const Duration(seconds: 3));
      final gateway = OnlineVoiceGateway(
        localParser: LocalNluParser(),
        onlineProcessor: processor,
      );

      final result = await gateway.process('je vends 1 sac', online: true);

      expect(result.source, VoiceProcessingSource.repliLocal);
      expect(result.draft, isA<VoiceSaleDraft>());
    });

    test("erreur réseau ⇒ Repli_Local silencieux, jamais d'exception (R18.4)",
        () async {
      final processor = _FakeOnlineProcessor(shouldThrow: true);
      final gateway = OnlineVoiceGateway(
        localParser: LocalNluParser(),
        onlineProcessor: processor,
      );

      final result = await gateway.process('loyer 200 dollars', online: true);

      expect(result.source, VoiceProcessingSource.repliLocal);
      expect(result.draft, isA<VoiceExpenseDraft>());
    });

    test('un brouillon est toujours produit quelle que soit la condition (R18.6)',
        () async {
      final gateway = OnlineVoiceGateway(localParser: LocalNluParser());
      for (final online in [true, false]) {
        final result = await gateway.process('', online: online);
        expect(result.draft, isNotNull);
        expect(result.source, VoiceProcessingSource.repliLocal);
      }
    });

    test('Seuil_Latence vaut 2 secondes (R18.2)', () {
      expect(OnlineVoiceGateway.seuilLatence, const Duration(seconds: 2));
    });
  });
}
