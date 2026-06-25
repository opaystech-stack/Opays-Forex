import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/whatsapp/whatsapp_share_service.dart';
import '../../../domain/entities/credit.dart';
import '../../../domain/entities/customer.dart';
import '../domain/credit_math.dart';
import '../domain/reminder_message_builder.dart';

/// WhatsAppReminderButton — bouton « Relancer sur WhatsApp » d'un Credit en
/// retard (R16.1, R16.3, R16.4), couche `presentation` des Crédits.
///
/// ## Rôle métier
/// - **Affichage conditionnel (R16.1)** : le bouton n'apparaît que si le
///   [credit] présente un retard de Remboursement ([CreditMath.isOverdue]).
///   Pour un Credit soldé, le widget se réduit à néant ([SizedBox.shrink]).
/// - **Génération + partage (R16.2, R16.3)** : au clic, génère le message de
///   Relance_WhatsApp en français via [ReminderMessageBuilder] (nom du Client +
///   solde restant) puis déclenche le Partage_WhatsApp vers le numéro WhatsApp
///   du Client via l'abstraction [WhatsAppShareService.shareReminder].
/// - **Conditionnement au numéro (R16.4)** : si le [customer] n'a pas de numéro
///   WhatsApp ([Customer.hasWhatsApp] faux), le bouton est désactivé et un
///   message français indique qu'un numéro WhatsApp est requis.
///
/// ## Offline-first & charte
/// Le Partage_WhatsApp passe par un deep link `wa.me` / partage natif : aucune
/// dépendance réseau bloquante, aucun écran « connexion requise ». En cas
/// d'échec d'ouverture de WhatsApp, un message français non bloquant est affiché
/// (SnackBar) sans révéler de secret. Les libellés sont en français quel que
/// soit le réglage de langue (R19.7) et le bouton respecte la cible tactile
/// minimale de 48 dp héritée du [AppTheme].
class WhatsAppReminderButton extends ConsumerWidget {
  const WhatsAppReminderButton({
    required this.customer,
    required this.credit,
    super.key,
  });

  /// Client destinataire de la Relance_WhatsApp. Son numéro WhatsApp
  /// ([Customer.whatsapp]) conditionne l'activation du bouton (R16.4).
  final Customer customer;

  /// Credit concerné par la relance : son retard conditionne l'affichage
  /// (R16.1) et son solde restant alimente le message (R16.2).
  final Credit credit;

  /// Libellé du bouton (français, R19.7).
  static const String label = 'Relancer sur WhatsApp';

  /// Message affiché lorsque le Client n'a pas de numéro WhatsApp (R16.4).
  static const String missingWhatsAppMessage =
      'Numéro WhatsApp requis pour relancer ce client.';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // R16.1 : le bouton n'est présenté que pour un Credit en retard.
    if (!CreditMath.isOverdue(credit)) {
      return const SizedBox.shrink();
    }

    final canRemind = customer.hasWhatsApp; // R16.4

    return Column(
      key: const Key('whatsapp_reminder'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        FilledButton.icon(
          key: const Key('whatsapp_reminder_button'),
          // R16.4 : désactivé (onPressed null) en l'absence de numéro WhatsApp.
          onPressed: canRemind ? () => _remind(context, ref) : null,
          icon: const Icon(Icons.chat_rounded),
          label: const Text(label),
        ),
        if (!canRemind) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            missingWhatsAppMessage,
            key: const Key('whatsapp_reminder_missing_number'),
            style: Theme.of(context)
                .textTheme
                .bodyMedium
                ?.copyWith(color: DesignTokens.danger),
          ),
        ],
      ],
    );
  }

  /// Génère le message de Relance_WhatsApp (R16.2) et déclenche le
  /// Partage_WhatsApp vers le numéro du Client (R16.3). En cas d'échec, informe
  /// le Commercant en français sans bloquer.
  Future<void> _remind(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final message = ReminderMessageBuilder.build(
      customer: customer,
      credit: credit,
    );
    try {
      await ref.read(whatsAppShareServiceProvider).shareReminder(
            recipientPhone: customer.whatsapp!,
            message: message,
          );
    } on WhatsAppShareException catch (e) {
      messenger
        ..clearSnackBars()
        ..showSnackBar(SnackBar(content: Text(e.message)));
    }
  }
}
