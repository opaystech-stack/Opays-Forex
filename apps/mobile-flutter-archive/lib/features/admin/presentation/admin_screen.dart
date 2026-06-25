import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/rbac_gate.dart';
import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../employees/presentation/employee_management_gate.dart';
import '../employees/presentation/employees_screen.dart';
import '../stores/application/store_selector_controller.dart';

/// Espace_Admin — point d'entrée d'administration (R6.x, R7.x, R8.x, R9.x).
///
/// Regroupe, sous contrôle RBAC (R18.3) :
/// - le Selecteur_Boutiques (bascule locale de la Boutique_Active, R6.x) ;
/// - la gestion des employés (réservée au Propriétaire via [EmployeeManagementGate],
///   R7.5) ;
/// - l'abonnement et les fonctions premium (R8.x) ;
/// - le module Assurance verrouillé (R9.x).
///
/// Les sections non autorisées pour le Role courant sont masquées. Libellés
/// français, charte OpaysBiz, aucun chargement réseau bloquant.
class AdminScreen extends ConsumerStatefulWidget {
  const AdminScreen({super.key});

  @override
  ConsumerState<AdminScreen> createState() => _AdminScreenState();
}

class _AdminScreenState extends ConsumerState<AdminScreen> {
  @override
  void initState() {
    super.initState();
    // Charge les Boutiques du Tenant depuis le Stockage_Local (offline-first).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(storeSelectorControllerProvider.notifier).load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final role = ref.watch(currentRoleProvider);
    final text = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Administration')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          if (RbacGate.isAllowedOrDenied(role, AppFeature.storeManagement)) ...[
            Text('Boutiques', style: text.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            const _StoreSelectorSection(),
            const SizedBox(height: AppSpacing.lg),
          ],
          EmployeeManagementGate(
            child: _AdminTile(
              icon: Icons.badge_rounded,
              title: 'Employés & rôles',
              subtitle: 'Inviter, gérer les accès (RBAC)',
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const EmployeesScreen(),
                ),
              ),
            ),
          ),
          if (RbacGate.isAllowedOrDenied(
            role,
            AppFeature.subscriptionManagement,
          )) ...[
            const SizedBox(height: AppSpacing.md),
            _AdminTile(
              icon: Icons.workspace_premium_rounded,
              title: 'Abonnement',
              subtitle: 'Plan, quotas & fonctions premium',
              onTap: () => Navigator.of(context).pushNamed('/subscription'),
            ),
          ],
          if (RbacGate.isAllowedOrDenied(role, AppFeature.insuranceModule)) ...[
            const SizedBox(height: AppSpacing.md),
            _AdminTile(
              icon: Icons.shield_rounded,
              title: 'Assurance',
              subtitle: 'Bientôt disponible — verrouillé (réglementation)',
              onTap: () => Navigator.of(context).pushNamed('/insurance'),
            ),
          ],
        ],
      ),
    );
  }
}

/// Section Selecteur_Boutiques : bascule locale de la Boutique_Active (R6.x).
class _StoreSelectorSection extends ConsumerWidget {
  const _StoreSelectorSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(storeSelectorControllerProvider);
    final text = Theme.of(context).textTheme;

    if (!state.loaded) {
      return const AppCard(
        child: Center(
          child: Padding(
            padding: EdgeInsets.all(AppSpacing.md),
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }
    if (state.stores.isEmpty) {
      return AppCard(
        child: Row(
          children: [
            const Icon(
              Icons.store_mall_directory_outlined,
              color: DesignTokens.textSecondary,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text(
                'Aucune boutique disponible. Les boutiques seront '
                'synchronisées depuis votre compte.',
                style: text.bodyMedium,
              ),
            ),
          ],
        ),
      );
    }
    if (!state.hasMultipleStores) {
      // Une seule Boutique → auto-sélectionnée, simple affichage (R6.6).
      return AppCard(
        child: Row(
          children: [
            const Icon(Icons.storefront_rounded, color: DesignTokens.accent),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Text(state.activeStoreName, style: text.titleMedium),
            ),
            Text('Boutique active', style: text.bodySmall),
          ],
        ),
      );
    }
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Column(
        children: [
          for (final store in state.stores)
            ListTile(
              key: Key('store_option_${store.id}'),
              leading: Icon(
                store.id == state.activeStoreId
                    ? Icons.radio_button_checked_rounded
                    : Icons.radio_button_unchecked_rounded,
                color: store.id == state.activeStoreId
                    ? DesignTokens.accent
                    : DesignTokens.textSecondary,
              ),
              title: Text(store.name),
              onTap: () => ref
                  .read(storeSelectorControllerProvider.notifier)
                  .selectStore(store.id),
            ),
        ],
      ),
    );
  }
}

class _AdminTile extends StatelessWidget {
  const _AdminTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      onTap: onTap,
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: DesignTokens.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: Icon(icon, color: DesignTokens.accent),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: text.titleMedium),
                const SizedBox(height: 2),
                Text(subtitle, style: text.bodyMedium),
              ],
            ),
          ),
          const Icon(
            Icons.chevron_right_rounded,
            color: DesignTokens.textSecondary,
          ),
        ],
      ),
    );
  }
}
