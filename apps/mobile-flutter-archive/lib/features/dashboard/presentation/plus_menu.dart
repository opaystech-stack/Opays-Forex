import 'package:flutter/material.dart';

import '../../../core/theme/design_tokens.dart';
import '../../../core/theme/voice_first_theme.dart' show VoiceFirstDimensions;
import '../../intelligence/presentation/feature_gate.dart'
    show LockedBadge, kUpgradePromptMessage;
import '../domain/dashboard_layout.dart';
import 'dashboard_navigation.dart';

/// PlusMenu — `Menu_Plus`, tiroir latéral des fonctions secondaires (R10.1).
///
/// Regroupe les entrées secondaires calculées par le `DashboardComposer`
/// (configuration, abonnement, pays, mentions légales) hors du
/// `Tableau_Bord_Adaptatif` afin de garder l'écran d'accueil simple, **sans
/// perdre** l'accès aux fonctions de configuration. La composition est déjà
/// filtrée par `RbacGate` en amont (R10.2, R10.3) : seules les entrées
/// autorisées pour le Role parviennent ici.
///
/// Comportement de gating (R10.5) : une entrée **verrouillée** par l'Abonnement
/// affiche un badge « Verrouillé » et redirige, à l'activation, vers l'écran
/// d'Abonnement (invite de mise à niveau) via [onUpgrade] au lieu de sa route
/// nominale.
///
/// Réutilise exclusivement la `Charte_Unifiee` ([DesignTokens]) — aucune
/// seconde feuille de style.
class PlusMenu extends StatelessWidget {
  /// Construit le tiroir `Menu_Plus`.
  const PlusMenu({
    required this.entries,
    required this.onSelect,
    required this.onUpgrade,
    super.key,
  });

  /// Titre du tiroir (FR).
  static const String title = 'Plus';

  /// Entrées secondaires à présenter (déjà filtrées par RBAC).
  final List<DashboardAction> entries;

  /// Appelé avec la route nominale d'une entrée déverrouillée activée.
  final void Function(String route) onSelect;

  /// Appelé lorsqu'une entrée **verrouillée** est activée (mise à niveau).
  final VoidCallback onUpgrade;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Drawer(
      key: const Key('dashboard_plus_menu'),
      backgroundColor: DesignTokens.background,
      child: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.all(DesignTokens.spaceLg),
              child: Text(
                title,
                style: text.titleLarge?.copyWith(
                  color: DesignTokens.textPrimary,
                  fontWeight: DesignTokens.weightBold,
                ),
              ),
            ),
            const Divider(height: 1, color: DesignTokens.border),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(
                  vertical: DesignTokens.spaceSm,
                ),
                children: [
                  for (final entry in entries)
                    _PlusMenuTile(
                      action: entry,
                      onTap: () => entry.locked
                          ? onUpgrade()
                          : onSelect(presentationFor(entry.id).route),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Entrée individuelle du `Menu_Plus` (cible tactile ≥ 48 dp).
class _PlusMenuTile extends StatelessWidget {
  const _PlusMenuTile({required this.action, required this.onTap});

  final DashboardAction action;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final presentation = presentationFor(action.id);
    final text = Theme.of(context).textTheme;
    return ListTile(
      key: plusMenuEntryKey(action.id),
      minLeadingWidth: VoiceFirstDimensions.minTouchTargetDp,
      minVerticalPadding: DesignTokens.spaceMd,
      leading: Icon(presentation.icon, color: DesignTokens.accent),
      title: Text(
        action.label,
        style: text.titleMedium?.copyWith(color: DesignTokens.textPrimary),
      ),
      subtitle: action.locked
          ? Text(
              kUpgradePromptMessage,
              style: text.bodySmall
                  ?.copyWith(color: DesignTokens.textSecondary),
            )
          : null,
      trailing: action.locked
          ? const LockedBadge()
          : const Icon(
              Icons.chevron_right_rounded,
              color: DesignTokens.textSecondary,
            ),
      onTap: onTap,
    );
  }
}
