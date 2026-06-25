import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../core/theme/design_tokens.dart';
import '../../../core/theme/voice_first_theme.dart' show VoiceFirstDimensions;
import '../../../core/widgets/voice_mic_button.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../../intelligence/application/feature_gating_controller.dart';
import '../../intelligence/domain/subscription_view.dart';
import '../../intelligence/presentation/feature_gate.dart' show LockedBadge;
import '../domain/dashboard_composer.dart';
import '../domain/dashboard_layout.dart';
import 'dashboard_navigation.dart';
import 'plus_menu.dart';

/// DashboardScreen — `Tableau_Bord_Adaptatif`, écran d'accueil par Role (R6–R10).
///
/// Rend les **quatre archétypes de layout** (Caissier/Commercial, Magasinier,
/// Comptable, Proprietaire/Super Admin) à partir de l'unique fonction pure
/// [DashboardComposer.compose] : aucune logique de composition, de RBAC ou de
/// gating n'est dupliquée ici. La présentation se contente de **rendre** la
/// [DashboardLayout] obtenue et de router vers les écrans cibles.
///
/// Garanties de présentation :
///  - **Action « Vendre »** rendue comme `Bouton_Micro` géant (≥ 96 dp, R6.3),
///    via le [VoiceMicButton] partagé ; les autres actions principales sont des
///    tuiles à cible tactile ≥ 48 dp (R6.3) ;
///  - **« Dépense petite caisse »** ouvre la saisie d'une Depense (R6.4) ;
///  - l'action OCR du Magasinier **réutilise** le parcours
///    d'`intelligent-stock-rag-ocr` (R7.3) sans le redéfinir ;
///  - les fonctions secondaires sont reléguées au [PlusMenu] (R10.1) ;
///  - les fonctions hors Abonnement sont marquées **verrouillées** et invitent à
///    la mise à niveau (R10.5).
///
/// Réutilise exclusivement la `Charte_Unifiee` ([DesignTokens]). Tous les
/// libellés sont en français.
class DashboardScreen extends ConsumerWidget {
  /// Construit l'écran d'accueil adaptatif.
  const DashboardScreen({super.key});

  /// Nom de route de l'écran d'accueil adaptatif (câblage tâche 15.1).
  static const String routeName = DashboardRoutes.dashboard;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(currentRoleProvider);
    final scope = ref.watch(tenantScopeProvider);
    // Le gating est dérivé de `GET /subscription` (offline-first, non bloquant) ;
    // en l'absence de données, aucun verrouillage n'est appliqué (R10.4).
    final subscription = ref.watch(featureGatingControllerProvider).valueOrNull ??
        const SubscriptionView(plan: '');

    if (role == null) {
      // Aucune session/Role résolu : aucune fonction sensible (défense en
      // profondeur). L'écran adaptatif n'est atteint qu'après authentification.
      return const Scaffold(
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(DesignTokens.spaceLg),
            child: Text(
              'Aucune session active.',
              style: TextStyle(color: DesignTokens.textSecondary, fontSize: 16),
            ),
          ),
        ),
      );
    }

    final layout = const DashboardComposer().compose(
      role: role,
      scope: scope,
      subscription: subscription,
    );
    final storeName = ref.watch(activeStoreProvider)?.name ?? '';
    final micActions =
        layout.primaryActions.where((a) => presentationFor(a.id).isMic);
    final tileActions =
        layout.primaryActions.where((a) => !presentationFor(a.id).isMic);

    return Scaffold(
      backgroundColor: DesignTokens.background,
      appBar: AppBar(
        title: Text(role.label),
        actions: [
          Builder(
            builder: (context) => IconButton(
              key: const Key('dashboard_plus_menu_button'),
              icon: const Icon(Icons.menu_rounded),
              tooltip: PlusMenu.title,
              onPressed: () => Scaffold.of(context).openEndDrawer(),
            ),
          ),
        ],
      ),
      endDrawer: PlusMenu(
        entries: layout.plusMenu,
        onSelect: (route) => Navigator.of(context).pushNamed(route),
        onUpgrade: () =>
            Navigator.of(context).pushNamed(DashboardRoutes.subscription),
      ),
      body: ListView(
        padding: const EdgeInsets.all(DesignTokens.spaceLg),
        children: [
          if (storeName.isNotEmpty) ...[
            _ActiveStoreBanner(storeName: storeName),
            const SizedBox(height: DesignTokens.spaceLg),
          ],
          // Action « Vendre » → Bouton_Micro géant (≥ 96 dp, R6.3).
          for (final action in micActions) ...[
            Center(
              child: VoiceMicButton(
                key: dashboardActionKey(action.id),
                listening: false,
                onTap: () => _activate(context, action),
                label: action.label,
              ),
            ),
            const SizedBox(height: DesignTokens.spaceLg),
          ],
          // Autres actions principales → tuiles (cible tactile ≥ 48 dp, R6.3).
          for (final action in tileActions) ...[
            _DashboardActionTile(
              action: action,
              onTap: () => _activate(context, action),
            ),
            const SizedBox(height: DesignTokens.spaceMd),
          ],
        ],
      ),
    );
  }

  /// Active une action : route nominale si déverrouillée, sinon invite de mise à
  /// niveau (R10.5).
  void _activate(BuildContext context, DashboardAction action) {
    final route = action.locked
        ? DashboardRoutes.subscription
        : presentationFor(action.id).route;
    Navigator.of(context).pushNamed(route);
  }
}

/// Bandeau d'en-tête affichant la Boutique_Active (contexte de composition R10.2).
class _ActiveStoreBanner extends StatelessWidget {
  const _ActiveStoreBanner({required this.storeName});

  final String storeName;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(DesignTokens.spaceMd),
      decoration: const BoxDecoration(
        color: DesignTokens.surfaceMuted,
        borderRadius: DesignTokens.borderRadiusCard,
      ),
      child: Row(
        children: [
          const Icon(Icons.storefront_rounded, color: DesignTokens.accent),
          const SizedBox(width: DesignTokens.spaceMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Boutique active', style: text.bodySmall),
                Text(storeName, style: text.titleMedium),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Tuile d'action principale du dashboard (cible tactile ≥ 48 dp, R6.3).
///
/// Une action **verrouillée** par l'Abonnement (R10.5) affiche un badge
/// « Verrouillé » et redirige vers l'invite de mise à niveau à l'activation.
class _DashboardActionTile extends StatelessWidget {
  const _DashboardActionTile({required this.action, required this.onTap});

  final DashboardAction action;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final presentation = presentationFor(action.id);
    final text = Theme.of(context).textTheme;
    return Material(
      color: DesignTokens.surface,
      borderRadius: DesignTokens.borderRadiusCard,
      child: InkWell(
        key: dashboardActionKey(action.id),
        borderRadius: DesignTokens.borderRadiusCard,
        onTap: onTap,
        child: ConstrainedBox(
          // Cible tactile ≥ 48 dp garantie (R6.3).
          constraints: const BoxConstraints(
            minHeight: VoiceFirstDimensions.minTouchTargetDp,
          ),
          child: Padding(
            padding: const EdgeInsets.all(DesignTokens.spaceMd),
            child: Row(
              children: [
                Container(
                  width: VoiceFirstDimensions.minTouchTargetDp,
                  height: VoiceFirstDimensions.minTouchTargetDp,
                  decoration: BoxDecoration(
                    color: DesignTokens.surfaceMuted,
                    borderRadius:
                        BorderRadius.circular(DesignTokens.radiusSm),
                  ),
                  child: Icon(presentation.icon, color: DesignTokens.accent),
                ),
                const SizedBox(width: DesignTokens.spaceMd),
                Expanded(
                  child: Text(
                    action.label,
                    style: text.titleMedium
                        ?.copyWith(color: DesignTokens.textPrimary),
                  ),
                ),
                if (action.locked)
                  const LockedBadge()
                else
                  const Icon(
                    Icons.chevron_right_rounded,
                    color: DesignTokens.textSecondary,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
