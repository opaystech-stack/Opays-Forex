import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/auth/rbac_gate.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/widgets/app_card.dart';
import '../data/employees_repository.dart';

/// Écran Employés & rôles (R7.x).
///
/// Liste les employés du Tenant (`GET /employees`, R7.1) et permet d'en créer
/// avec un Role assignable (Caissier/Gestionnaire, R7.2). L'accès à cet écran est
/// déjà restreint au Propriétaire par `EmployeeManagementGate` (R7.5). Fonction
/// d'administration en ligne : les erreurs réseau sont affichées en français.
class EmployeesScreen extends ConsumerWidget {
  const EmployeesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final employeesAsync = ref.watch(employeesListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Employés & rôles')),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('add_employee_fab'),
        onPressed: () => _openCreateSheet(context, ref),
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Nouvel employé'),
      ),
      body: employeesAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _Hint(
          icon: Icons.cloud_off_rounded,
          message: 'Impossible de charger les employés. Vérifiez votre '
              'connexion.\n$e',
        ),
        data: (employees) {
          if (employees.isEmpty) {
            return const _Hint(
              icon: Icons.groups_outlined,
              message: 'Aucun employé. Invitez votre premier collaborateur.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: employees.length,
            separatorBuilder: (_, __) =>
                const SizedBox(height: AppSpacing.md),
            itemBuilder: (_, index) => _EmployeeTile(employee: employees[index]),
          );
        },
      ),
    );
  }

  Future<void> _openCreateSheet(BuildContext context, WidgetRef ref) async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _CreateEmployeeSheet(),
    );
    if (created ?? false) {
      ref.invalidate(employeesListProvider);
    }
  }
}

class _EmployeeTile extends StatelessWidget {
  const _EmployeeTile({required this.employee});

  final Employee employee;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: DesignTokens.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: const Icon(Icons.badge_rounded, color: DesignTokens.accent),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(employee.name, style: text.titleMedium),
                Text(
                  employee.role?.label ?? employee.position,
                  style: text.bodySmall,
                ),
              ],
            ),
          ),
          if (!employee.active)
            Text('Inactif', style: text.bodySmall),
        ],
      ),
    );
  }
}

/// Feuille de création d'un employé avec Role assignable (R7.2).
class _CreateEmployeeSheet extends ConsumerStatefulWidget {
  const _CreateEmployeeSheet();

  @override
  ConsumerState<_CreateEmployeeSheet> createState() =>
      _CreateEmployeeSheetState();
}

class _CreateEmployeeSheetState extends ConsumerState<_CreateEmployeeSheet> {
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  MerchantRole _role = MerchantRole.caissier;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      setState(() => _error = "Le nom de l'employé est obligatoire.");
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(employeesRepositoryProvider).create(
            _role,
            name: name,
            phone: _phoneController.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = "Impossible de créer l'employé. Vérifiez votre connexion.";
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg + bottomInset,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Nouvel employé', style: text.titleLarge),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const Key('employee_name_field'),
            controller: _nameController,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: "Nom de l'employé",
              prefixIcon: Icon(Icons.person_rounded),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('employee_phone_field'),
            controller: _phoneController,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
              labelText: 'Téléphone (optionnel)',
              prefixIcon: Icon(Icons.phone_rounded),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          DropdownButtonFormField<MerchantRole>(
            key: const Key('employee_role_dropdown'),
            initialValue: _role,
            decoration: const InputDecoration(labelText: 'Rôle'),
            items: [
              for (final role in EmployeesRepository.assignableRoles)
                DropdownMenuItem<MerchantRole>(
                  value: role,
                  child: Text(role.label),
                ),
            ],
            onChanged: (value) {
              if (value != null) setState(() => _role = value);
            },
          ),
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              _error!,
              key: const Key('employee_error'),
              style: const TextStyle(color: DesignTokens.danger),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            key: const Key('employee_submit'),
            onPressed: _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Créer'),
          ),
        ],
      ),
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: DesignTokens.textSecondary),
            const SizedBox(height: AppSpacing.md),
            Text(
              message,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }
}
