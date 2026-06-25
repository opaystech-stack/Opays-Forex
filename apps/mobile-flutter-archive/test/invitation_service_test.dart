import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/auth/rbac_gate.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';
import 'package:opaysbiz/features/admin/employees/data/invitation_service.dart';

/// Capture les appels de Partage_WhatsApp pour vérifier le câblage sans plugin.
class _RecordingShareService implements WhatsAppShareService {
  Uri? sharedOrderLink;
  String? sharedMessage;
  String? sharedRecipient;
  bool shouldThrow = false;

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) async {}

  @override
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  }) async {
    if (shouldThrow) {
      throw const WhatsAppShareException("Impossible d'ouvrir WhatsApp.");
    }
    sharedOrderLink = orderLink;
    sharedMessage = message;
    sharedRecipient = recipientPhone;
  }

  @override
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  }) async {}
}

void main() {
  group('InvitationService.generate (R7.4)', () {
    test('génère un code formaté et un lien profond pour la Boutique_Active',
        () {
      final share = _RecordingShareService();
      final service = InvitationService(
        shareService: share,
        storeId: 'store-1',
        codeGenerator: () => 'K7P29QXM',
      );

      final invitation = service.generate(role: MerchantRole.caissier);

      expect(invitation.code, 'K7P2-9QXM');
      expect(invitation.role, MerchantRole.caissier);
      expect(invitation.storeId, 'store-1');

      final link = invitation.attachLink;
      expect(link.scheme, 'https');
      expect(link.host, 'opays.io');
      expect(link.path, '/inviter');
      // Le code voyage sans tiret pour faciliter la comparaison destinataire.
      expect(link.queryParameters['code'], 'K7P29QXM');
      expect(link.queryParameters['store'], 'store-1');
      expect(link.queryParameters['role'], 'CAISSIER');
    });

    test('rejette un Role non assignable à un employé', () {
      final service = InvitationService(
        shareService: _RecordingShareService(),
        storeId: 'store-1',
      );

      expect(
        () => service.generate(role: MerchantRole.proprietaire),
        throwsArgumentError,
      );
    });

    test('exige une Boutique_Active (storeId vide → InvitationException)', () {
      final service = InvitationService(
        shareService: _RecordingShareService(),
        storeId: '',
      );

      expect(
        () => service.generate(role: MerchantRole.gestionnaire),
        throwsA(isA<InvitationException>()),
      );
    });

    test('génère un code par défaut sûr, alphanumérique majuscule, sans ambigus',
        () {
      final service = InvitationService(
        shareService: _RecordingShareService(),
        storeId: 'store-1',
      );

      final invitation = service.generate(role: MerchantRole.caissier);
      final raw = invitation.code.replaceAll('-', '');

      expect(raw, matches(RegExp(r'^[A-Z2-9]+$')));
      expect(raw.length, 8);
      // Pas de caractères ambigus dans l'alphabet par défaut.
      expect(raw, isNot(contains('O')));
      expect(raw, isNot(contains('0')));
      expect(raw, isNot(contains('I')));
      expect(raw, isNot(contains('1')));
    });
  });

  group('InvitationService.shareViaWhatsApp (R7.4)', () {
    test('partage le lien de rattachement avec un message français', () async {
      final share = _RecordingShareService();
      final service = InvitationService(
        shareService: share,
        storeId: 'store-1',
        codeGenerator: () => 'K7P29QXM',
      );

      final invitation = service.generate(role: MerchantRole.gestionnaire);
      await service.shareViaWhatsApp(
        invitation,
        recipientPhone: '+243810000000',
      );

      expect(share.sharedOrderLink, invitation.attachLink);
      expect(share.sharedRecipient, '+243810000000');
      expect(share.sharedMessage, contains('Gestionnaire'));
      expect(share.sharedMessage, contains('K7P2-9QXM'));
    });

    test('inviteViaWhatsApp génère puis partage en une action', () async {
      final share = _RecordingShareService();
      final service = InvitationService(
        shareService: share,
        storeId: 'store-9',
        codeGenerator: () => 'ABCDWXYZ',
      );

      final invitation =
          await service.inviteViaWhatsApp(role: MerchantRole.caissier);

      expect(invitation.storeId, 'store-9');
      expect(share.sharedOrderLink, invitation.attachLink);
    });

    test('propage l’échec de partage (WhatsAppShareException)', () async {
      final share = _RecordingShareService()..shouldThrow = true;
      final service = InvitationService(
        shareService: share,
        storeId: 'store-1',
        codeGenerator: () => 'ABCDWXYZ',
      );

      final invitation = service.generate(role: MerchantRole.caissier);

      expect(
        () => service.shareViaWhatsApp(invitation),
        throwsA(isA<WhatsAppShareException>()),
      );
    });
  });
}
