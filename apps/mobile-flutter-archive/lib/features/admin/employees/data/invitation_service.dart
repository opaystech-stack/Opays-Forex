import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/auth/rbac_gate.dart';
import '../../../../core/whatsapp/whatsapp_share_service.dart';
import '../../stores/application/store_selector_controller.dart';
import 'employees_repository.dart';

/// Générateur du code brut d'une Invitation_Employe, injectable pour rester
/// testable sans dépendre du hasard.
///
/// Renvoie une chaîne **alphanumérique majuscule** non vide (sans séparateur) ;
/// [InvitationService] se charge ensuite du formatage présentable.
typedef InvitationCodeGenerator = String Function();

/// Échec de génération/partage d'une Invitation_Employe, exprimé en **français**
/// (jamais de détail technique sensible).
///
/// La couche application/UI affiche [message] tel quel et peut proposer une
/// nouvelle tentative.
class InvitationException implements Exception {
  const InvitationException(this.message);

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  @override
  String toString() => 'InvitationException($message)';
}

/// Invitation_Employe : code de rattachement + lien profond, pour attacher un
/// employé à la Boutique_Active avec un Role donné (R7.4).
///
/// Modèle immuable. Le [code] est destiné à être saisi par l'employé à
/// l'installation, tandis que [attachLink] encapsule le même code dans un lien
/// profond OpaysBiz partageable (WhatsApp, SMS, etc.).
class EmployeeInvitation {
  const EmployeeInvitation({
    required this.code,
    required this.role,
    required this.storeId,
  });

  /// Code de rattachement présentable (alphanumérique majuscule, ex. `K7P2-9QXM`).
  final String code;

  /// Role RBAC attribué à l'employé rattaché (∈ {Caissier, Gestionnaire}).
  final MerchantRole role;

  /// Boutique_Active à laquelle l'employé sera rattaché (R7.4).
  final String storeId;

  /// Lien profond OpaysBiz de rattachement, encapsulant [code], [storeId] et le
  /// Role. Ouvre l'App_Mobile sur le parcours de rattachement employé.
  ///
  /// Forme : `https://opays.io/inviter?code=<code>&store=<storeId>&role=<wire>`.
  /// Le code est transmis **sans tiret** pour faciliter la comparaison côté
  /// destinataire ; le formatage à tirets reste purement d'affichage.
  Uri get attachLink => Uri.https('opays.io', '/inviter', <String, String>{
        'code': code.replaceAll('-', ''),
        'store': storeId,
        'role': role.wireName,
      });

  @override
  bool operator ==(Object other) =>
      other is EmployeeInvitation &&
      other.code == code &&
      other.role == role &&
      other.storeId == storeId;

  @override
  int get hashCode => Object.hash(code, role, storeId);

  @override
  String toString() =>
      'EmployeeInvitation(code: $code, role: ${role.wireName}, '
      'storeId: $storeId)';
}

/// InvitationService — génère un code d'invitation ou un Lien_Commande WhatsApp
/// de rattachement d'un employé à la Boutique_Active (couche `data`, R7.4).
///
/// ## Rôle (R7.4)
/// Lorsque le Propriétaire active « Inviter un employé », ce service produit une
/// [EmployeeInvitation] portant :
/// - un **code d'invitation** présentable (saisie manuelle), et
/// - un **lien profond** de rattachement, partageable en une action sur WhatsApp
///   ([shareViaWhatsApp]) via l'abstraction [WhatsAppShareService] (tâche 11.2).
///
/// ## Génération locale (offline-first)
/// Le code est généré **localement** (aucun appel réseau requis) : conformément
/// au pilier offline-first, inviter un employé n'exige pas de connexion. Le code
/// par défaut est tiré d'un générateur **cryptographiquement sûr**
/// ([Random.secure]) ; il est injectable pour les tests.
///
/// ## Isolation multi-tenant / multi-boutique (R7.4, R7.6)
/// Le rattachement vise la **Boutique_Active du Tenant authentifié** : un
/// [storeId] non vide est exigé avant toute génération. Le Role est restreint aux
/// rôles assignables à un employé ([EmployeesRepository.assignableRoles] :
/// { Caissier, Gestionnaire }) ; toute autre valeur est rejetée.
class InvitationService {
  InvitationService({
    required WhatsAppShareService shareService,
    required this.storeId,
    InvitationCodeGenerator? codeGenerator,
  })  : _shareService = shareService,
        _generateCode = codeGenerator ?? _defaultSecureCode;

  final WhatsAppShareService _shareService;

  /// Identifiant de la Boutique_Active de rattachement (R7.4). Chaîne vide si
  /// aucune Boutique n'est active.
  final String storeId;

  final InvitationCodeGenerator _generateCode;

  /// Longueur du code brut généré par défaut (caractères alphanumériques).
  static const int _codeLength = 8;

  /// Alphabet du code par défaut : majuscules + chiffres, **sans** caractères
  /// ambigus (`O`, `0`, `I`, `1`) pour limiter les erreurs de saisie.
  static const String _alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  /// Génère une [EmployeeInvitation] pour rattacher un employé avec [role]
  /// (R7.4).
  ///
  /// Lève [InvitationException] si aucune Boutique_Active n'est sélectionnée
  /// (message français), et [ArgumentError] si [role] n'est pas assignable à un
  /// employé ({ Caissier, Gestionnaire }).
  EmployeeInvitation generate({required MerchantRole role}) {
    if (storeId.isEmpty) {
      throw const InvitationException(
        'Sélectionnez une boutique active avant d’inviter un employé.',
      );
    }
    if (!EmployeesRepository.assignableRoles.contains(role)) {
      throw ArgumentError.value(
        role,
        'role',
        'Role non assignable à un employé : ${role.label}',
      );
    }
    return EmployeeInvitation(
      code: _formatCode(_generateCode()),
      role: role,
      storeId: storeId,
    );
  }

  /// Partage l'[invitation] sur WhatsApp en une action (lien profond de
  /// rattachement + message **français**), via [WhatsAppShareService].
  ///
  /// [recipientPhone] optionnel : sans lui, WhatsApp propose de choisir le
  /// destinataire. Tout échec de partage est remonté en [WhatsAppShareException]
  /// (message français) pour permettre une nouvelle tentative côté UI.
  Future<void> shareViaWhatsApp(
    EmployeeInvitation invitation, {
    String? recipientPhone,
    String? message,
  }) {
    return _shareService.shareOrderLink(
      orderLink: invitation.attachLink,
      message: message ?? defaultInvitationMessage(invitation),
      recipientPhone: recipientPhone,
    );
  }

  /// Génère **et** partage immédiatement une Invitation_Employe sur WhatsApp en
  /// une seule action (R7.4), puis retourne l'invitation générée.
  Future<EmployeeInvitation> inviteViaWhatsApp({
    required MerchantRole role,
    String? recipientPhone,
    String? message,
  }) async {
    final invitation = generate(role: role);
    await shareViaWhatsApp(
      invitation,
      recipientPhone: recipientPhone,
      message: message,
    );
    return invitation;
  }

  /// Message d'invitation **français** par défaut accompagnant le lien de
  /// rattachement partagé.
  static String defaultInvitationMessage(EmployeeInvitation invitation) =>
      'Bonjour ! Vous êtes invité·e à rejoindre la boutique sur OpaysBiz comme '
      '${invitation.role.label}. Code de rattachement : ${invitation.code}. '
      'Ouvrez ce lien pour vous rattacher :';

  /// Formate un code brut en groupes de 4 caractères séparés par un tiret pour
  /// en faciliter la lecture (ex. `K7P29QXM` → `K7P2-9QXM`).
  static String _formatCode(String raw) {
    final cleaned = raw.replaceAll(RegExp('[^A-Za-z0-9]'), '').toUpperCase();
    if (cleaned.length <= 4) return cleaned;
    final buffer = StringBuffer();
    for (var i = 0; i < cleaned.length; i += 4) {
      if (i > 0) buffer.write('-');
      buffer.write(cleaned.substring(i, min(i + 4, cleaned.length)));
    }
    return buffer.toString();
  }

  /// Générateur par défaut : code alphanumérique tiré d'une source
  /// cryptographiquement sûre ([Random.secure]).
  static String _defaultSecureCode() {
    final rng = Random.secure();
    final buffer = StringBuffer();
    for (var i = 0; i < _codeLength; i++) {
      buffer.write(_alphabet[rng.nextInt(_alphabet.length)]);
    }
    return buffer.toString();
  }
}

/// Provider du `InvitationService`, lié à l'abstraction [WhatsAppShareService]
/// interchangeable (tâche 11.2) et à la Boutique_Active courante
/// ([activeStoreIdProvider], tâche 6.1) pour garantir le rattachement à la bonne
/// Boutique (R7.4).
final invitationServiceProvider = Provider<InvitationService>((ref) {
  return InvitationService(
    shareService: ref.watch(whatsAppShareServiceProvider),
    storeId: ref.watch(activeStoreIdProvider),
  );
});
