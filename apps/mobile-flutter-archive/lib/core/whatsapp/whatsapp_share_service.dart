import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

/// Fonction de lancement d'URL, injectable pour rester testable sans plugin.
///
/// La signature reflète `url_launcher.launchUrl` : renvoie `true` si l'URL a
/// pu être ouverte (application WhatsApp ou navigateur), `false` sinon.
typedef WhatsAppUrlLauncher = Future<bool> Function(Uri uri);

/// Échec d'un Partage_WhatsApp exprimé en français (jamais de secret divulgué).
///
/// La couche application/UI affiche [message] tel quel et peut proposer une
/// nouvelle tentative (R12.4, R16.x).
class WhatsAppShareException implements Exception {
  const WhatsAppShareException(this.message);

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  @override
  String toString() => 'WhatsAppShareException($message)';
}

/// Abstraction du Partage_WhatsApp (R11.4, R12.2, R16.3).
///
/// Conformément à la règle d'abstraction `WhatsAppProvider` du steering
/// technique, le métier et l'UI ne dépendent que de cette interface. On démarre
/// sur un partage par deep link `wa.me` / partage natif (proto OpenWA),
/// puis on basculera vers la WhatsApp Business API officielle (360dialog/Twilio)
/// en surchargeant simplement l'implémentation — sans toucher aux repositories
/// ni aux écrans.
abstract class WhatsAppShareService {
  /// Partage une Facture_PDF vers un destinataire WhatsApp (R11.4).
  ///
  /// [message] : texte d'accompagnement en français (inclut généralement le
  /// lien public de la Facture_PDF). [recipientPhone] est optionnel : s'il est
  /// absent, WhatsApp propose au Commercant de choisir le destinataire.
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  });

  /// Propose le Partage_WhatsApp d'un Lien_Commande produit en une action
  /// (R12.2). [recipientPhone] optionnel : sélection du contact sinon.
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  });

  /// Déclenche la Relance_WhatsApp d'un Client en retard (R16.3).
  ///
  /// [recipientPhone] est requis : le bouton « Relancer sur WhatsApp » est
  /// désactivé côté UI lorsque le Client n'a pas de numéro (R16.4).
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  });
}

/// Implémentation par deep link `wa.me` reposant sur `url_launcher`.
///
/// Construit une URL `https://wa.me/<numéro>?text=<message encodé>` ouverte en
/// application externe (WhatsApp si installé, sinon navigateur → WhatsApp Web).
/// Aucune dépendance au métier : seules des chaînes/URI sont manipulées.
class DeepLinkWhatsAppShareService implements WhatsAppShareService {
  DeepLinkWhatsAppShareService({WhatsAppUrlLauncher? launcher})
      : _launch = launcher ??
            ((uri) => launchUrl(uri, mode: LaunchMode.externalApplication));

  final WhatsAppUrlLauncher _launch;

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) =>
      _share(message: message, phone: recipientPhone);

  @override
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  }) {
    final base = (message ?? '').trim();
    final text = base.isEmpty ? orderLink.toString() : '$base\n$orderLink';
    return _share(message: text, phone: recipientPhone);
  }

  @override
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  }) {
    if (normalizePhone(recipientPhone) == null) {
      throw const WhatsAppShareException(
        'Un numéro WhatsApp est requis pour envoyer la relance.',
      );
    }
    return _share(message: message, phone: recipientPhone);
  }

  Future<void> _share({required String message, String? phone}) async {
    final uri = buildWhatsAppUri(message: message, phone: phone);
    final bool launched;
    try {
      launched = await _launch(uri);
    } catch (_) {
      throw const WhatsAppShareException(
        "Impossible d'ouvrir WhatsApp. Veuillez réessayer.",
      );
    }
    if (!launched) {
      throw const WhatsAppShareException(
        "Impossible d'ouvrir WhatsApp. Vérifiez qu'il est installé, puis réessayez.",
      );
    }
  }

  /// Construit l'URI `wa.me` de Partage_WhatsApp (pure, testable sans plugin).
  ///
  /// - Avec [phone] : `https://wa.me/<numéro>?text=<message>` (chat ciblé).
  /// - Sans [phone] : `https://wa.me/?text=<message>` (sélection du contact).
  ///
  /// Le [message] est toujours encodé pour l'URL (espaces, sauts de ligne,
  /// accents français), évitant toute injection dans la query string.
  static Uri buildWhatsAppUri({required String message, String? phone}) {
    final number = normalizePhone(phone);
    final query = <String, String>{};
    if (message.trim().isNotEmpty) {
      query['text'] = message;
    }
    return Uri.https('wa.me', number == null ? '/' : '/$number', query);
  }

  /// Normalise un numéro au format attendu par `wa.me` : chiffres uniquement,
  /// indicatif pays inclus, sans `+`, espaces ni séparateurs.
  ///
  /// Renvoie `null` si aucun chiffre n'est présent (numéro absent/invalide),
  /// ce qui permet d'ouvrir le sélecteur de contact plutôt que d'échouer.
  static String? normalizePhone(String? phone) {
    if (phone == null) return null;
    final digits = phone.replaceAll(RegExp('[^0-9]'), '');
    return digits.isEmpty ? null : digits;
  }
}

/// Service de Partage_WhatsApp partagé (abstraction interchangeable).
///
/// Branché par défaut sur l'implémentation deep link `wa.me`. Pour basculer
/// vers la WhatsApp Business API (envoi serveur via le Backend), il suffit de
/// surcharger ce provider — le métier et l'UI restent inchangés.
final whatsAppShareServiceProvider = Provider<WhatsAppShareService>(
  (ref) => DeepLinkWhatsAppShareService(),
);
