import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';

void main() {
  group('TranscriptEvent', () {
    test('partial crée un événement non final', () {
      const event = TranscriptEvent.partial('deux pagnes');

      expect(event.transcript, 'deux pagnes');
      expect(event.isFinal, isFalse);
    });

    test('finalized crée un événement final', () {
      const event = TranscriptEvent.finalized('deux pagnes a 5000');

      expect(event.transcript, 'deux pagnes a 5000');
      expect(event.isFinal, isTrue);
    });

    test('égalité de valeur sur transcript et isFinal', () {
      const a = TranscriptEvent(transcript: 'abc', isFinal: true);
      const b = TranscriptEvent(transcript: 'abc', isFinal: true);
      const c = TranscriptEvent(transcript: 'abc', isFinal: false);

      expect(a, equals(b));
      expect(a.hashCode, equals(b.hashCode));
      expect(a, isNot(equals(c)));
    });
  });

  group('Constantes STT par défaut', () {
    test('locale par défaut = fr-FR (R3.4)', () {
      expect(kDefaultSttLocaleId, 'fr-FR');
    });

    test('pause par défaut = 2 secondes (R3.2)', () {
      expect(kDefaultSttPauseFor, const Duration(seconds: 2));
    });
  });
}
