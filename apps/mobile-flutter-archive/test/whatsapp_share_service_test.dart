import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';

void main() {
  group('normalizePhone', () {
    test('retire le + et les séparateurs en gardant les chiffres', () {
      expect(
        DeepLinkWhatsAppShareService.normalizePhone('+243 81 234 56 78'),
        '243812345678',
      );
      expect(
        DeepLinkWhatsAppShareService.normalizePhone('(243)-81-234-5678'),
        '243812345678',
      );
    });

    test('renvoie null pour un numéro absent ou sans chiffre', () {
      expect(DeepLinkWhatsAppShareService.normalizePhone(null), isNull);
      expect(DeepLinkWhatsAppShareService.normalizePhone(''), isNull);
      expect(DeepLinkWhatsAppShareService.normalizePhone('   '), isNull);
      expect(DeepLinkWhatsAppShareService.normalizePhone('+++'), isNull);
    });
  });

  group('buildWhatsAppUri', () {
    test('cible le chat du destinataire quand un numéro est fourni', () {
      final uri = DeepLinkWhatsAppShareService.buildWhatsAppUri(
        message: 'Bonjour',
        phone: '+243812345678',
      );
      expect(uri.scheme, 'https');
      expect(uri.host, 'wa.me');
      expect(uri.path, '/243812345678');
      expect(uri.queryParameters['text'], 'Bonjour');
    });

    test('ouvre le sélecteur de contact sans numéro', () {
      final uri = DeepLinkWhatsAppShareService.buildWhatsAppUri(
        message: 'Bonjour',
      );
      expect(uri.path, '/');
      expect(uri.queryParameters['text'], 'Bonjour');
    });

    test('encode accents, espaces et sauts de ligne du message', () {
      final uri = DeepLinkWhatsAppShareService.buildWhatsAppUri(
        message: 'Solde dû : 5\nMerci à bientôt',
      );
      // La query encodée ne contient ni espace brut ni saut de ligne.
      expect(uri.query.contains(' '), isFalse);
      expect(uri.query.contains('\n'), isFalse);
      // Et redécode bien le message d'origine.
      expect(uri.queryParameters['text'], 'Solde dû : 5\nMerci à bientôt');
    });

    test('omet la query text quand le message est vide', () {
      final uri = DeepLinkWhatsAppShareService.buildWhatsAppUri(message: '   ');
      expect(uri.queryParameters.containsKey('text'), isFalse);
    });
  });

  group('DeepLinkWhatsAppShareService', () {
    test('shareInvoice lance une URL wa.me ciblant le destinataire', () async {
      Uri? launched;
      final service = DeepLinkWhatsAppShareService(
        launcher: (uri) async {
          launched = uri;
          return true;
        },
      );

      await service.shareInvoice(
        message: 'Votre facture : https://opays.io/f/1',
        recipientPhone: '+243812345678',
      );

      expect(launched, isNotNull);
      expect(launched!.host, 'wa.me');
      expect(launched!.path, '/243812345678');
      expect(
        launched!.queryParameters['text'],
        'Votre facture : https://opays.io/f/1',
      );
    });

    test('shareOrderLink concatène le message et le lien', () async {
      Uri? launched;
      final service = DeepLinkWhatsAppShareService(
        launcher: (uri) async {
          launched = uri;
          return true;
        },
      );

      await service.shareOrderLink(
        message: 'Commandez ici',
        orderLink: Uri.parse('https://opays.io/o/abc'),
      );

      expect(
        launched!.queryParameters['text'],
        'Commandez ici\nhttps://opays.io/o/abc',
      );
    });

    test('shareReminder exige un numéro WhatsApp valide', () async {
      final service = DeepLinkWhatsAppShareService(
        launcher: (_) async => true,
      );

      expect(
        () => service.shareReminder(recipientPhone: '   ', message: 'Relance'),
        throwsA(isA<WhatsAppShareException>()),
      );
    });

    test('lève une WhatsAppShareException quand le lancement échoue', () async {
      final service = DeepLinkWhatsAppShareService(
        launcher: (_) async => false,
      );

      expect(
        () => service.shareInvoice(message: 'x', recipientPhone: '243812345678'),
        throwsA(isA<WhatsAppShareException>()),
      );
    });
  });
}
