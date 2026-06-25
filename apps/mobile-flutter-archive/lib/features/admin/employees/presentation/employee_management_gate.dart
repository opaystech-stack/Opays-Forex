import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../application/employee_management_visibility.dart';

/// Porte de visibilité RBAC de la **gestion des employés** (couche `presentation`).
///
/// Applique la règle R7.5 : la gestion des employés n'est rendue que si le Role
/// courant l'autorise (Propriétaire). Pour tout autre Role — ou sans Role résolu
/// — la section est **masquée** (rendu d'un widget vide), de sorte que seules les
/// fonctions autorisées pour le Role restent visibles dans l'Espace_Admin.
///
/// La décision provient de [employeeManagementVisibilityProvider], qui s'appuie
/// sur la règle pure `RbacGate` (Property 12). Masquer la section côté mobile
/// **complète** le contrôle d'accès serveur sans jamais le remplacer
/// (OWASP A01).
class EmployeeManagementGate extends ConsumerWidget {
  const EmployeeManagementGate({
    required this.child,
    this.fallback,
    super.key,
  });

  /// Contenu de gestion des employés, rendu uniquement si le Role l'autorise.
  final Widget child;

  /// Widget de repli affiché lorsque la gestion est masquée. Par défaut, un
  /// widget vide (la section disparaît entièrement, R7.5).
  final Widget? fallback;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final allowed = ref.watch(canManageEmployeesProvider);
    if (allowed) return child;
    return fallback ?? const SizedBox.shrink();
  }
}
