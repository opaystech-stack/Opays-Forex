import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../domain/insurance_lock_guard.dart';

/// Verrou réglementaire du Module_Assurance (Requirement 9).
///
/// Le module reste **visible** dans l'Espace_Admin pour que le Commercant
/// sache qu'il existe, mais il est présenté grisé, cadenassé et clairement
/// indisponible :
///
/// * R9.1 — indicateur visuel grisé + cadenas ;
/// * R9.2 — mention réglementaire française affichée à proximité, en
///   permanence ;
/// * R9.3 — toute tentative d'activation réaffiche la mention et maintient le
///   module non souscriptible ;
/// * R9.4 — l'activation est bloquée tant que la mention réglementaire ne peut
///   pas être affichée avec succès ;
/// * R9.5 — aucune soumission de souscription n'est possible depuis
///   l'App_Mobile (il n'existe volontairement aucun chemin de souscription).
///
/// Cette vue **gouverne l'accès** à l'assurance : l'écran souscriptible
/// historique (`InsuranceScreen`) n'est pas atteignable depuis la navigation.
class InsuranceLockView extends StatefulWidget {
  const InsuranceLockView({super.key});

  /// Mention réglementaire affichée à proximité du module (R9.2).
  ///
  /// Exposée en constante afin d'être vérifiable par les tests et garantir
  /// qu'elle reste non vide (pré-condition d'activation, R9.4).
  static const String regulatoryMention =
      'Conformément à la réglementation en vigueur, la souscription '
      "d'assurance n'est pas disponible depuis l'application mobile OpaysBiz. "
      'Ce module nécessite des validations complémentaires et sera ouvert '
      'ultérieurement.';

  /// Libellé court signalant l'ouverture future du module.
  static const String comingSoonBadge = 'Bientôt disponible';

  /// Libellé court signalant le motif réglementaire du verrou.
  static const String lockedBadge = 'Verrouillé (réglementation)';

  /// La souscription est désactivée de manière permanente côté mobile (R9.5).
  ///
  /// Aucune logique de l'application ne doit jamais passer cette valeur à
  /// `true` : il n'existe aucun chemin de souscription. Délègue à la garde pure
  /// [InsuranceLockGuard] (source de vérité unique de l'invariant).
  static const bool subscriptionEnabled = InsuranceLockGuard.subscriptionEnabled;

  /// L'activation (réaffichage de la mention) n'est autorisée que si la
  /// mention réglementaire peut être affichée avec succès (R9.4).
  static bool get canActivate =>
      const InsuranceLockGuard(regulatoryMention: regulatoryMention)
          .canActivate;

  @override
  State<InsuranceLockView> createState() => _InsuranceLockViewState();
}

class _InsuranceLockViewState extends State<InsuranceLockView> {
  /// Tente « d'activer » le module (R9.3) : réaffiche la mention réglementaire
  /// et maintient le module non souscriptible.
  ///
  /// L'activation est bloquée tant que la mention ne peut pas être affichée
  /// avec succès (R9.4). Aucune soumission de souscription n'est déclenchée
  /// (R9.5) : la seule conséquence possible est l'affichage de la mention.
  Future<void> _attemptActivation() async {
    // R9.4 — garde-fou : si la mention ne peut pas être affichée, on bloque
    // l'activation sans rien faire d'autre.
    if (!InsuranceLockView.canActivate) return;

    await showDialog<void>(
      context: context,
      barrierColor: DesignTokens.textPrimary.withValues(alpha: 0.35),
      builder: (dialogContext) => _RegulatoryMentionDialog(
        onClose: () => Navigator.of(dialogContext).pop(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Assurance')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          _LockedModuleCard(onActivate: _attemptActivation),
          const SizedBox(height: AppSpacing.lg),
          // R9.2 — mention réglementaire affichée en permanence à proximité.
          const _RegulatoryMentionCard(),
          const SizedBox(height: AppSpacing.lg),
          Text(
            'Vous serez informé dès que la souscription d’assurance sera '
            'ouverte.',
            style: text.bodyMedium,
          ),
        ],
      ),
    );
  }
}

/// Carte du module Assurance : grisée, cadenassée et accompagnée de badges
/// d'état (R9.1). Reste tactile pour pouvoir réafficher la mention (R9.3),
/// mais n'ouvre jamais de parcours de souscription (R9.5).
class _LockedModuleCard extends StatelessWidget {
  const _LockedModuleCard({required this.onActivate});

  final Future<void> Function() onActivate;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      key: const Key('insurance_lock_card'),
      onTap: onActivate,
      // Léger fond gris clair pour l'effet « grisé / désactivé ».
      color: DesignTokens.surfaceMuted,
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              // Icône module grisée + cadenas superposé (R9.1).
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: DesignTokens.border,
                      borderRadius: BorderRadius.circular(AppRadii.sm),
                    ),
                    child: const Icon(
                      Icons.shield_rounded,
                      color: DesignTokens.textSecondary,
                      size: 22,
                    ),
                  ),
                  Positioned(
                    right: -4,
                    bottom: -4,
                    child: Container(
                      padding: const EdgeInsets.all(AppSpacing.xs),
                      decoration: const BoxDecoration(
                        color: DesignTokens.textSecondary,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.lock_rounded,
                        key: Key('insurance_lock_icon'),
                        color: Colors.white,
                        size: 14,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Assurance',
                      // Texte atténué : module désactivé.
                      style: text.titleMedium?.copyWith(
                        color: DesignTokens.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Micro-assurance du commerce',
                      style: text.bodyMedium,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          const Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              _StatusBadge(
                key: Key('insurance_coming_soon_badge'),
                icon: Icons.schedule_rounded,
                label: InsuranceLockView.comingSoonBadge,
              ),
              _StatusBadge(
                key: Key('insurance_locked_badge'),
                icon: Icons.gavel_rounded,
                label: InsuranceLockView.lockedBadge,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Pastille d'état (grise) pour signaler « Bientôt disponible » et
/// « Verrouillé (réglementation) ».
class _StatusBadge extends StatelessWidget {
  const _StatusBadge({
    required this.icon,
    required this.label,
    super.key,
  });

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: DesignTokens.border,
        borderRadius: BorderRadius.circular(AppRadii.pill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: DesignTokens.textSecondary),
          const SizedBox(width: AppSpacing.xs),
          Text(
            label,
            style: const TextStyle(
              color: DesignTokens.textPrimary,
              fontWeight: FontWeight.w600,
              fontSize: 13,
            ),
          ),
        ],
      ),
    );
  }
}

/// Carte affichant en permanence la mention réglementaire (R9.2).
class _RegulatoryMentionCard extends StatelessWidget {
  const _RegulatoryMentionCard();

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.info_outline_rounded,
            color: DesignTokens.accent,
            size: 22,
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Information réglementaire', style: text.titleMedium),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  InsuranceLockView.regulatoryMention,
                  key: const Key('insurance_regulatory_mention'),
                  style: text.bodyMedium,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Boîte de dialogue réaffichant la mention réglementaire lors d'une tentative
/// d'activation (R9.3). Elle ne propose aucune action de souscription (R9.5) :
/// l'unique action est la fermeture.
class _RegulatoryMentionDialog extends StatelessWidget {
  const _RegulatoryMentionDialog({required this.onClose});

  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Dialog(
      backgroundColor: DesignTokens.surface,
      shape: const RoundedRectangleBorder(borderRadius: AppRadii.card),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.lock_rounded, color: DesignTokens.textSecondary),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text('Module verrouillé', style: text.titleLarge),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              InsuranceLockView.regulatoryMention,
              key: const Key('insurance_regulatory_mention_dialog'),
              style: text.bodyMedium,
            ),
            const SizedBox(height: AppSpacing.lg),
            FilledButton(
              key: const Key('insurance_mention_close'),
              onPressed: onClose,
              child: const Text('J’ai compris'),
            ),
          ],
        ),
      ),
    );
  }
}
