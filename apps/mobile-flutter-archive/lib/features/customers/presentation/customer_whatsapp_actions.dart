import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/whatsapp/whatsapp_share_service.dart';
import '../../../domain/entities/customer.dart';

/// CustomerWhatsAppShareButton — bouton de Partage_WhatsApp d'une fiche Client,
/// couche `presentation` de la Base_Clients (R13.4).
///
/// ## Rôle métier (R13.4)
/// La fiche [customer] est **conservée dans tous les cas**, qu'elle possède ou
/// non un numéro WhatsApp : ce widget ne crée ni ne supprime jamais de fiche, il
/// se contente de **conditionner** les actions de Partage_WhatsApp.
/// - **Activé** ssi le Client possède un numéro WhatsApp ([Customer.hasWhatsApp]
///   vrai). Le clic déclenche alors l'action de partage fournie par l'appelant
///   ([onShare]), qui s'appuie sur l'abstraction [WhatsAppShareService].
/// - **Désactivé** (onPressed `null`) lorsque le Client n'a pas de numéro
///   WhatsApp : un message français indique qu'un numéro WhatsApp est requis.
///
/// ## Réutilisable et découplé
/// Le contenu partagé (facture, lien, relance, contact…) n'est pas l'affaire de
/// ce widget : il reçoit l'action concrète via [onShare]. Sa seule
/// responsabilité est le **conditionnement à la présence du numéro** (R13.4),
/// partagé par toutes les actions WhatsApp d'une fiche Client.
///
/// ## Offline-first & charte
/// Le Partage_WhatsApp passe par l'abstraction `WhatsAppProvider` (deep link
/// `wa.me` / partage natif au MVP) : aucune dépendance réseau bloquante, aucun
/// écran « connexion requise ». En cas d'échec, un message français non bloquant
/// est affiché (SnackBar) sans révéler de secret. Les libellés sont en français
/// quel que soit le réglage de langue (R19.7) et le bouton respecte la cible
/// tactile minimale de 48 dp héritée du [AppTheme] (R19.5).
class CustomerWhatsAppShareButton extends ConsumerWidget {
  const CustomerWhatsAppShareButton({
    required this.customer,
    required this.onShare,
    this.label = defaultLabel,
    this.icon = Icons.chat_rounded,
    super.key,
  });

  /// Client concerné. Son numéro WhatsApp ([Customer.whatsapp]) conditionne
  /// l'activation des actions de Partage_WhatsApp (R13.4).
  final Customer customer;

  /// Action de Partage_WhatsApp concrète à exécuter au clic (facture, lien,
  /// relance…). Elle s'appuie sur [WhatsAppShareService]. N'est invoquée que si
  /// le Client possède un numéro WhatsApp.
  final Future<void> Function(WhatsAppShareService service) onShare;

  /// Libellé du bouton (français, R19.7).
  final String label;

  /// Icône d'illustration du bouton.
  final IconData icon;

  /// Libellé par défaut du bouton de partage (français, R19.7).
  static const String defaultLabel = 'Partager sur WhatsApp';

  /// Message affiché lorsque le Client n'a pas de numéro WhatsApp (R13.4).
  static const String missingWhatsAppMessage =
      'Numéro WhatsApp requis pour partager avec ce client.';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final canShare = customer.hasWhatsApp; // R13.4

    return Column(
      key: const Key('customer_whatsapp_actions'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        FilledButton.icon(
          key: const Key('customer_whatsapp_share_button'),
          // R13.4 : désactivé (onPressed null) en l'absence de numéro WhatsApp ;
          // la fiche Client reste, elle, inchangée.
          onPressed: canShare ? () => _share(context, ref) : null,
          icon: Icon(icon),
          label: Text(label),
        ),
        if (!canShare) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            missingWhatsAppMessage,
            key: const Key('customer_whatsapp_missing_number'),
            style: Theme.of(context)
                .textTheme
                .bodyMedium
                ?.copyWith(color: DesignTokens.danger),
          ),
        ],
      ],
    );
  }

  /// Déclenche l'action de Partage_WhatsApp fournie. En cas d'échec, informe le
  /// Commercant en français sans bloquer (SnackBar), sans révéler de secret.
  Future<void> _share(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await onShare(ref.read(whatsAppShareServiceProvider));
    } on WhatsAppShareException catch (e) {
      messenger
        ..clearSnackBars()
        ..showSnackBar(SnackBar(content: Text(e.message)));
    }
  }
}
